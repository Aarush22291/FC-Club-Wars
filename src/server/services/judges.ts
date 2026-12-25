import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Judge, JudgeAssignment, Me } from "@/contracts/models";
import { getDb } from "@/db";
import { appUsers, evaluations, judgeAssignments, teams } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { requireRole } from "@/server/auth/policy";
import { lockEvent, type Reader } from "./access";
import { logoUrl } from "./teams";

export async function listJudges(actor: Me): Promise<Judge[]> {
  requireRole(actor, "ADMIN");
  const result = await getDb().execute<Judge>(
    sql`select a.id, coalesce(u.name, 'Judge') as name, coalesce(u.email, '') as email, a.is_active as "isActive" from app_users a left join neon_auth."user" u on u.id::text = a.id where a.role = 'JUDGE' order by name, a.id`,
  );
  return result.rows;
}

export async function provisionJudge(actor: Me, id: string): Promise<Judge> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor);
    const result = await tx.execute<{
      id: string;
      name: string;
      email: string;
    }>(
      sql`select id::text as id, name, email from neon_auth."user" where id::text = ${id}`,
    );
    const user = result.rows[0];
    if (!user) throw new ApiError(404, "NOT_FOUND", "Identity not found.");
    const [created] = await tx
      .insert(appUsers)
      .values({ id, role: "JUDGE" })
      .onConflictDoNothing()
      .returning();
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

export async function setAssignments(
  actor: Me,
  assignments: JudgeAssignment[],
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
            eq(appUsers.role, "JUDGE"),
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
      await tx
        .insert(judgeAssignments)
        .values(
          changed.map((assignment) => ({
            ...assignment,
            assignedBy: actor.id,
          })),
        );
    return readAssignments(tx);
  });
}

export async function judgeTeams(actor: Me) {
  requireRole(actor, "JUDGE");
  const rows = await getDb()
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
    .orderBy(teams.name);
  return rows.map((team) => ({
    id: team.id,
    name: team.name,
    logoUrl: logoUrl(team),
  }));
}
