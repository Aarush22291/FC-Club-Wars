import "server-only";
import { createHash } from "node:crypto";
import type { ListPage } from "@/server/http/pagination";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Judge, JudgeAssignment, Me } from "@/contracts/models";
import { getDb } from "@/db";
import { appUsers, evaluations, judgeAssignments, teams } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { providerIdentity } from "@/server/auth/provider-identity";
import { requirePermission, requireRole } from "@/server/auth/policy";
import { lockEvent, type Reader } from "./access";
import { logoUrl } from "./teams";

export async function listJudges(actor: Me, page?: ListPage): Promise<Judge[]> {
  requireRole(actor, "ADMIN");
  const result = await getDb().execute<Judge>(
    sql`select a.id, coalesce(u.name, 'Judge') as name, coalesce(u.email, '') as email, (a.is_active and (a.role = 'JUDGE' or 'JUDGING' = any(a.permissions))) as "isActive", (a.role = 'STAFF') as "isStaff" from app_users a left join neon_auth."user" u on u.id::text = a.id where a.role = 'JUDGE' or (a.role = 'STAFF' and ('JUDGING' = any(a.permissions) or exists(select 1 from judge_assignments j where j.judge_id = a.id))) order by name, a.id limit ${page?.take ?? 2147483647} offset ${page?.offset ?? 0}`,
  );
  return result.rows;
}

export async function provisionJudge(actor: Me, id: string): Promise<Judge> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor);
    const user = await providerIdentity(tx, id);
    if (user.id !== id)
      throw new ApiError(404, "NOT_FOUND", "Identity not found.");
    const {
      rows: [created],
    } = await tx.execute(
      sql`insert into app_users (id, role) values (${id}, 'JUDGE') on conflict do nothing returning id`,
    );
    if (!created)
      throw new ApiError(
        409,
        "DUPLICATE_RESOURCE",
        "Application access already exists for this account.",
      );
    return { ...user, isActive: true };
  });
}

export async function revokeJudge(actor: Me, id: string) {
  requireRole(actor, "ADMIN");
  await getDb().transaction(async (tx) => {
    await lockEvent(tx, actor);
    const [judge] = await tx
      .update(appUsers)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(appUsers.id, id), eq(appUsers.role, "JUDGE")))
      .returning();
    if (!judge) throw new ApiError(404, "NOT_FOUND", "Judge not found.");
  });
}

async function readAssignments(db: Reader): Promise<JudgeAssignment[]> {
  return db
    .select({
      judgeId: judgeAssignments.judgeId,
      teamId: judgeAssignments.teamId,
    })
    .from(judgeAssignments)
    .orderBy(judgeAssignments.teamId);
}

export async function listAssignments(actor: Me): Promise<JudgeAssignment[]> {
  requireRole(actor, "ADMIN");
  return readAssignments(getDb());
}

export function assignmentsEtag(assignments: JudgeAssignment[]) {
  return (
    '"' +
    createHash("sha256")
      .update(
        JSON.stringify(
          assignments.map(({ teamId, judgeId }) => [teamId, judgeId]),
        ),
      )
      .digest("hex") +
    '"'
  );
}

export async function setAssignments(
  actor: Me,
  assignments: JudgeAssignment[],
  expected: string | null,
) {
  requireRole(actor, "ADMIN");
  if (
    new Set(assignments.map((assignment) => assignment.teamId)).size !==
    assignments.length
  )
    throw new ApiError(
      422,
      "VALIDATION_ERROR",
      "Each team can have only one judge.",
    );
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor);
    const previous = await readAssignments(tx);
    if (expected !== assignmentsEtag(previous))
      throw new ApiError(
        409,
        "VERSION_CONFLICT",
        "Assignments changed. Reload and retry.",
      );
    const next = new Map(
      assignments.map((assignment) => [assignment.teamId, assignment.judgeId]),
    );
    const existing = new Map(
      previous.map((assignment) => [assignment.teamId, assignment.judgeId]),
    );
    const changed = assignments.filter(
      (assignment) => existing.get(assignment.teamId) !== assignment.judgeId,
    );
    if (changed.length) {
      const judgeIds = [
        ...new Set(changed.map((assignment) => assignment.judgeId)),
      ];
      const eligibleJudges = await tx
        .select({ id: appUsers.id })
        .from(appUsers)
        .where(
          and(
            inArray(appUsers.id, judgeIds),
            sql`(${appUsers.role} = 'JUDGE' or (${appUsers.role} = 'STAFF' and 'JUDGING' = any(${appUsers.permissions})))`,
            eq(appUsers.isActive, true),
          ),
        )
        .for("share");
      const eligibleTeams = await tx
        .select({ id: teams.id })
        .from(teams)
        .where(
          and(
            inArray(
              teams.id,
              changed.map((assignment) => assignment.teamId),
            ),
            eq(teams.approvalStatus, "APPROVED"),
            isNull(teams.archivedAt),
          ),
        )
        .for("share");
      if (
        eligibleJudges.length !== judgeIds.length ||
        eligibleTeams.length !== changed.length
      )
        throw new ApiError(
          422,
          "VALIDATION_ERROR",
          "Assignments require active judges and approved teams.",
        );
    }
    const removed = previous.filter(
      (assignment) => next.get(assignment.teamId) !== assignment.judgeId,
    );
    if (removed.length) {
      const ids = removed.map((assignment) => assignment.teamId);
      const [scored] = await tx
        .select({ id: evaluations.id })
        .from(evaluations)
        .where(inArray(evaluations.teamId, ids))
        .limit(1);
      if (scored)
        throw new ApiError(
          409,
          "HISTORY_CONFLICT",
          "Assignments with existing evaluations cannot be changed.",
        );
      await tx
        .delete(judgeAssignments)
        .where(inArray(judgeAssignments.teamId, ids));
    }
    if (changed.length)
      await tx.insert(judgeAssignments).values(
        changed.map((assignment) => ({
          ...assignment,
          assignedBy: actor.id,
        })),
      );
    return readAssignments(tx);
  });
}

export async function judgeTeams(
  actor: Me,
  page?: ListPage,
  db: Reader = getDb(),
) {
  requirePermission(actor, "JUDGING");
  const rows = await db
    .select({ id: teams.id, name: teams.name, logoKey: teams.logoKey })
    .from(judgeAssignments)
    .innerJoin(teams, eq(judgeAssignments.teamId, teams.id))
    .where(
      and(
        eq(judgeAssignments.judgeId, actor.id),
        eq(teams.approvalStatus, "APPROVED"),
        isNull(teams.archivedAt),
      ),
    )
    .orderBy(teams.name, teams.id)
    .limit(page?.take ?? 2147483647)
    .offset(page?.offset ?? 0);
  return rows.map((team) => ({
    id: team.id,
    name: team.name,
    logoUrl: logoUrl(team),
  }));
}
