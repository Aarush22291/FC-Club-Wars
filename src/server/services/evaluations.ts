import "server-only";
import type { ListPage } from "@/server/http/pagination";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Evaluation, EvaluationInput, Me } from "@/contracts/models";
import { getDb } from "@/db";
import {
  criteria,
  criterionScores,
  evaluations,
  judgeAssignments,
  rounds,
  teams,
} from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { requirePermission } from "@/server/auth/policy";
import { checkVersion, lockEvent, type Reader } from "./access";
import { validateScores } from "./scoring";

export async function evaluationDtos(
  db: Reader,
  rows: (typeof evaluations.$inferSelect)[],
): Promise<Evaluation[]> {
  if (!rows.length) return [];
  const scores = await db
    .select()
    .from(criterionScores)
    .where(
      inArray(
        criterionScores.evaluationId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(criterionScores.criterionId);
  const byEvaluation = Map.groupBy(scores, (score) => score.evaluationId);
  return rows.map((row) => ({
    id: row.id,
    teamId: row.teamId,
    roundId: row.roundId,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
    scores: (byEvaluation.get(row.id) ?? []).map((score) => ({
      criterionId: score.criterionId,
      score: score.scoreHundredths / 100,
    })),
  }));
}

export async function judgeEvaluations(
  actor: Me,
  roundId: string,
  page?: ListPage,
) {
  requirePermission(actor, "JUDGING");
  return getDb().transaction(
    async (tx) =>
      evaluationDtos(
        tx,
        await tx
          .select()
          .from(evaluations)
          .where(
            and(
              eq(evaluations.judgeId, actor.id),
              eq(evaluations.roundId, roundId),
            ),
          )
          .orderBy(evaluations.id)
          .limit(page?.take ?? 2147483647)
          .offset(page?.offset ?? 0),
      ),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function submitEvaluation(
  actor: Me,
  teamId: string,
  roundId: string,
  input: EvaluationInput,
) {
  requirePermission(actor, "JUDGING");
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor, "share");
    const [round] = await tx
      .select()
      .from(rounds)
      .where(eq(rounds.id, roundId));
    if (!round?.isActive)
      throw new ApiError(
        409,
        "ROUND_INACTIVE",
        "This round is no longer active.",
      );
    const [assignment] = await tx
      .select()
      .from(judgeAssignments)
      .where(
        and(
          eq(judgeAssignments.teamId, teamId),
          eq(judgeAssignments.judgeId, actor.id),
        ),
      );
    if (!assignment)
      throw new ApiError(
        403,
        "ASSIGNMENT_REQUIRED",
        "You are not assigned to this team.",
      );
    const [team] = await tx
      .select()
      .from(teams)
      .where(eq(teams.id, teamId))
      .for("update");
    if (!team || team.archivedAt || team.approvalStatus !== "APPROVED")
      throw new ApiError(
        403,
        "ASSIGNMENT_REQUIRED",
        "This team is not eligible for scoring.",
      );
    const eligibleCriteria = await tx
      .select()
      .from(criteria)
      .where(eq(criteria.roundId, roundId));
    const scores = validateScores(eligibleCriteria, input.scores);
    const [existing] = await tx
      .select()
      .from(evaluations)
      .where(
        and(
          eq(evaluations.judgeId, actor.id),
          eq(evaluations.teamId, teamId),
          eq(evaluations.roundId, roundId),
        ),
      )
      .for("update");
    let evaluation: typeof evaluations.$inferSelect;
    if (existing) {
      if (input.version === undefined)
        throw new ApiError(
          409,
          "VERSION_CONFLICT",
          "Reload the existing evaluation before updating.",
        );
      checkVersion(existing.version, input.version);
      [evaluation] = await tx
        .update(evaluations)
        .set({ updatedAt: new Date(), version: existing.version + 1 })
        .where(eq(evaluations.id, existing.id))
        .returning();
    } else {
      if (input.version !== undefined)
        throw new ApiError(
          409,
          "VERSION_CONFLICT",
          "The evaluation does not exist. Reload and retry.",
        );
      [evaluation] = await tx
        .insert(evaluations)
        .values({ judgeId: actor.id, teamId, roundId })
        .returning();
    }
    await tx
      .insert(criterionScores)
      .values(
        scores.map((score) => ({
          ...score,
          evaluationId: evaluation.id,
          roundId,
        })),
      )
      .onConflictDoUpdate({
        target: [criterionScores.evaluationId, criterionScores.criterionId],
        set: { scoreHundredths: sql`excluded.score_hundredths` },
      });
    return (await evaluationDtos(tx, [evaluation]))[0];
  });
}
