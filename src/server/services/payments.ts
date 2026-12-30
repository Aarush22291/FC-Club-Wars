import "server-only";
import type { ListPage } from "@/server/http/pagination";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Me, Payment } from "@/contracts/models";
import { getDb } from "@/db";
import { eventSettings, judgeAssignments, payments, teams } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { hasPermission, requirePermission } from "@/server/auth/policy";
import {
  deleteObject,
  objectResponse,
  uploadObject,
} from "@/server/storage/objects";
import {
  bumpTeam,
  checkVersion,
  lockActor,
  lockTeam,
  type Reader,
} from "./access";
import { logoUrl } from "./teams";
import { limitBucket, maybePruneRateLimits } from "./rate-limit";
import { diagnostic } from "@/server/http/diagnostics";
import { createHash } from "node:crypto";

function paymentDto(
  row: typeof payments.$inferSelect,
  teamName: string,
): Payment {
  return {
    id: row.id,
    teamId: row.teamId,
    teamName,
    status: row.status,
    reason: row.reason,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}

async function deleteUnreferenced(key: string) {
  // A transaction may have committed despite a transport error. Check both references before cleanup.
  try {
    const db = getDb();
    const [logo] = await db
      .select({ id: teams.id })
      .from(teams)
      .where(eq(teams.logoKey, key));
    const [payment] = await db
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.evidenceKey, key));
    if (!logo && !payment) await deleteObject(key);
  } catch (error) {
    console.warn("Object cleanup deferred for later reconciliation.", {
      objectKey: key,
      ...diagnostic(error),
    });
  }
}

async function assertPaymentUploadAllowed(db: Reader, teamId: string) {
  const [latest] = await db
    .select({ status: payments.status })
    .from(payments)
    .where(eq(payments.teamId, teamId))
    .orderBy(desc(payments.createdAt), desc(payments.id))
    .limit(1);
  if (latest && latest.status !== "REJECTED")
    throw new ApiError(
      409,
      "HISTORY_CONFLICT",
      "Your current payment evidence is awaiting review or verified.",
    );
}

export async function precheckUpload(
  actor: Me,
  teamId: string,
  payment: boolean,
) {
  // A short precondition check runs before reading or decoding large bodies.
  // The eventual write still rechecks everything under lock.
  await getDb().transaction(async (tx) => {
    await lockActor(tx, actor);
    const [team] = await tx.select().from(teams).where(eq(teams.id, teamId));
    if (!team || team.archivedAt || team.representativeId !== actor.id)
      throw new ApiError(404, "NOT_FOUND", "Team not found.");
    if (team.approvalStatus !== "APPROVED")
      throw new ApiError(
        403,
        "APPROVAL_REQUIRED",
        "Your registration must be approved.",
      );
    if (payment) await assertPaymentUploadAllowed(tx, teamId);
  });
  await maybePruneRateLimits();
  await limitBucket(
    `upload:${createHash("sha256").update(actor.id).digest("hex")}`,
    20,
  );
}

export async function uploadLogo(actor: Me, teamId: string, image: Buffer) {
  const key = await uploadObject("logo", teamId, image);
  try {
    const previous = await getDb().transaction(async (tx) => {
      const team = await lockTeam(tx, actor, teamId);
      await tx
        .update(teams)
        .set({ logoKey: key, version: team.version + 1, updatedAt: new Date() })
        .where(eq(teams.id, teamId));
      return team.logoKey;
    });
    if (previous) await deleteUnreferenced(previous);
    return { logoUrl: logoUrl({ id: teamId, logoKey: key }) };
  } catch (error) {
    await deleteUnreferenced(key);
    throw error;
  }
}

export async function uploadPayment(actor: Me, teamId: string, image: Buffer) {
  const key = await uploadObject("payment", teamId, image);
  try {
    return await getDb().transaction(async (tx) => {
      const team = await lockTeam(tx, actor, teamId);
      await assertPaymentUploadAllowed(tx, teamId);
      const [payment] = await tx
        .insert(payments)
        .values({ teamId, evidenceKey: key })
        .returning();
      await bumpTeam(tx, team);
      return { paymentId: payment.id, status: payment.status };
    });
  } catch (error) {
    await deleteUnreferenced(key);
    throw error;
  }
}

export async function listPayments(
  actor: Me,
  status?: "PENDING" | "VERIFIED" | "REJECTED",
  page?: ListPage,
) {
  requirePermission(actor, "PAYMENTS");
  const rows = await getDb()
    .select({ payment: payments, name: teams.name })
    .from(payments)
    .innerJoin(teams, eq(payments.teamId, teams.id))
    .where(
      and(
        isNull(teams.archivedAt),
        status ? eq(payments.status, status) : undefined,
      ),
    )
    .orderBy(desc(payments.createdAt), desc(payments.id))
    .limit(page?.take ?? 2147483647)
    .offset(page?.offset ?? 0);
  return rows.map(({ payment, name }) => paymentDto(payment, name));
}

export async function reviewPayment(
  actor: Me,
  id: string,
  status: "VERIFIED" | "REJECTED",
  reason: string | undefined,
  version: number,
) {
  requirePermission(actor, "PAYMENTS");
  return getDb().transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, id));
    if (!payment) throw new ApiError(404, "NOT_FOUND", "Payment not found.");
    const team = await lockTeam(
      tx,
      actor,
      payment.teamId,
      undefined,
      "PAYMENTS",
    );
    const [current] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, id))
      .for("update");
    checkVersion(current.version, version);
    if (current.status !== "PENDING")
      throw new ApiError(
        409,
        "HISTORY_CONFLICT",
        "This payment has already been reviewed.",
      );
    const [updated] = await tx
      .update(payments)
      .set({
        status,
        reason: reason ?? null,
        reviewedAt: new Date(),
        reviewedBy: actor.id,
        version: current.version + 1,
      })
      .where(eq(payments.id, id))
      .returning();
    await bumpTeam(tx, team);
    return paymentDto(updated, team.name);
  });
}

export async function readEvidence(actor: Me, id: string) {
  requirePermission(actor, "PAYMENTS");
  const [row] = await getDb()
    .select({ key: payments.evidenceKey })
    .from(payments)
    .where(eq(payments.id, id));
  if (!row) throw new ApiError(404, "NOT_FOUND", "Evidence not found.");
  return objectResponse(row.key);
}

export async function readLogo(actor: Me | undefined, teamId: string) {
  const [row] = await getDb()
    .select({ team: teams, public: eventSettings.leaderboardPublic })
    .from(teams)
    .leftJoin(eventSettings, eq(eventSettings.id, 1))
    .where(and(eq(teams.id, teamId), isNull(teams.archivedAt)));
  const team = row?.team;
  if (!team?.logoKey) throw new ApiError(404, "NOT_FOUND", "Logo not found.");
  if (actor?.role === "ADMIN") return objectResponse(team.logoKey);
  if (team.approvalStatus === "APPROVED") {
    if (
      row.public ||
      (actor?.role === "REP" && team.representativeId === actor.id)
    )
      return objectResponse(team.logoKey);
    if (actor && hasPermission(actor, "JUDGING")) {
      const [assignment] = await getDb()
        .select()
        .from(judgeAssignments)
        .where(
          and(
            eq(judgeAssignments.teamId, teamId),
            eq(judgeAssignments.judgeId, actor.id),
          ),
        );
      if (assignment) return objectResponse(team.logoKey);
    }
  }
  throw new ApiError(404, "NOT_FOUND", "Logo not found.");
}
