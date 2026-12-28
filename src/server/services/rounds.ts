import "server-only";
import type { ListPage } from "@/server/http/pagination";
import { asc, eq, inArray } from "drizzle-orm";
import type { Round, Me } from "@/contracts/models";
import type {
  roundCreateSchema,
  roundUpdateSchema,
} from "@/contracts/validation";
import type { z } from "zod";
import { getDb } from "@/db";
import { criteria, evaluations, rounds } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { hasPermission, requireRole } from "@/server/auth/policy";
import {
  checkVersion,
  isUniqueViolation,
  lockEvent,
  type Reader,
  type Transaction,
} from "./access";
import { completionForRound } from "./round-completion";

type RoundInput = z.infer<typeof roundCreateSchema>;
type RoundUpdate = z.infer<typeof roundUpdateSchema>;

export async function roundDtos(
  db: Reader,
  rows: (typeof rounds.$inferSelect)[],
): Promise<Round[]> {
  if (!rows.length) return [];
  const items = await db
    .select()
    .from(criteria)
    .where(
      inArray(
        criteria.roundId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(criteria.order));
  const byRound = Map.groupBy(items, (item) => item.roundId);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    order: row.order,
    isActive: row.isActive,
    incompleteCloseReason: row.incompleteCloseReason,
    incompleteCloseMissingCount: row.incompleteCloseMissingCount,
    version: row.version,
    criteria: (byRound.get(row.id) ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      maxScore: item.maxScoreHundredths / 100,
    })),
  }));
}

export async function listRounds(actor: Me, page?: ListPage) {
  requireRole(actor, "ADMIN");
  return getDb().transaction(
    async (tx) =>
      roundDtos(
        tx,
        await tx
          .select()
          .from(rounds)
          .orderBy(asc(rounds.order), asc(rounds.id))
          .limit(page?.take ?? 2147483647)
          .offset(page?.offset ?? 0),
      ),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function activeRound(actor: Me): Promise<Round | null> {
  if (actor.role !== "ADMIN" && !hasPermission(actor, "JUDGING"))
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Active-round scoring details are restricted.",
    );
  return getDb().transaction(
    async (tx) =>
      (
        await roundDtos(
          tx,
          await tx.select().from(rounds).where(eq(rounds.isActive, true)),
        )
      )[0] ?? null,
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

async function findRound(tx: Transaction, id: string) {
  const [round] = await tx.select().from(rounds).where(eq(rounds.id, id));
  if (!round) throw new ApiError(404, "NOT_FOUND", "Round not found.");
  return round;
}

async function insertCriteria(
  tx: Transaction,
  id: string,
  items: RoundInput["criteria"],
) {
  const names = items.map((item) => item.name.toLowerCase());
  if (new Set(names).size !== names.length)
    throw new ApiError(
      422,
      "VALIDATION_ERROR",
      "Criterion names must be distinct within a round.",
    );
  await tx.insert(criteria).values(
    items.map((item, index) => ({
      roundId: id,
      name: item.name,
      maxScoreHundredths: Math.round(item.maxScore * 100),
      order: index + 1,
    })),
  );
}

async function assertUnscored(tx: Transaction, id: string) {
  const [score] = await tx
    .select({ id: evaluations.id })
    .from(evaluations)
    .where(eq(evaluations.roundId, id))
    .limit(1);
  if (score)
    throw new ApiError(
      409,
      "HISTORY_CONFLICT",
      "Scored rounds cannot have their criteria changed or be removed.",
    );
}

export async function createRound(actor: Me, input: RoundInput) {
  requireRole(actor, "ADMIN");
  try {
    return await getDb().transaction(async (tx) => {
      await lockEvent(tx, actor);
      const [row] = await tx
        .insert(rounds)
        .values({ name: input.name, order: input.order, changedBy: actor.id })
        .returning();
      await insertCriteria(tx, row.id, input.criteria);
      return (await roundDtos(tx, [row]))[0];
    });
  } catch (error) {
    if (isUniqueViolation(error))
      throw new ApiError(
        409,
        "DUPLICATE_RESOURCE",
        "Round order must be unique.",
      );
    throw error;
  }
}

export async function updateRound(actor: Me, id: string, input: RoundUpdate) {
  requireRole(actor, "ADMIN");
  try {
    return await getDb().transaction(async (tx) => {
      await lockEvent(tx, actor);
      const round = await findRound(tx, id);
      checkVersion(round.version, input.version);
      if (input.criteria) {
        await assertUnscored(tx, id);
        if (round.isActive)
          throw new ApiError(
            409,
            "HISTORY_CONFLICT",
            "Deactivate the round before changing criteria.",
          );
        await tx.delete(criteria).where(eq(criteria.roundId, id));
        await insertCriteria(tx, id, input.criteria);
      }
      const [row] = await tx
        .update(rounds)
        .set({
          name: input.name,
          order: input.order,
          version: round.version + 1,
          changedBy: actor.id,
          updatedAt: new Date(),
        })
        .where(eq(rounds.id, id))
        .returning();
      return (await roundDtos(tx, [row]))[0];
    });
  } catch (error) {
    if (isUniqueViolation(error))
      throw new ApiError(
        409,
        "DUPLICATE_RESOURCE",
        "Round order must be unique.",
      );
    throw error;
  }
}

export async function setRoundActive(
  actor: Me,
  id: string,
  active: boolean,
  expected: {
    version: number;
    expectedActive: { id: string; version: number } | null;
    incompleteReason?: string;
  },
) {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor);
    const round = await findRound(tx, id);
    checkVersion(round.version, expected.version);
    const [previous] = await tx
      .select()
      .from(rounds)
      .where(eq(rounds.isActive, true));
    if (
      (previous?.id ?? null) !== (expected.expectedActive?.id ?? null) ||
      (previous?.version ?? null) !== (expected.expectedActive?.version ?? null)
    ) {
      throw new ApiError(
        409,
        "VERSION_CONFLICT",
        "The active round changed. Reload and retry.",
      );
    }
    if (round.isActive === active) return (await roundDtos(tx, [round]))[0];
    const closing = active ? previous : round;
    const missingCount = closing
      ? (await completionForRound(tx, closing.id, 0, 0)).missingCount
      : 0;
    if (missingCount && !expected.incompleteReason)
      throw new ApiError(
        409,
        "ROUND_INCOMPLETE",
        `${missingCount} eligible team(s) still need a complete evaluation. Review completion before closing.`,
      );
    const closeReason = missingCount ? expected.incompleteReason! : null;
    if (active && previous) {
      await tx
        .update(rounds)
        .set({
          isActive: false,
          updatedAt: new Date(),
          version: previous.version + 1,
          changedBy: actor.id,
          incompleteCloseReason: closeReason,
          incompleteCloseMissingCount: missingCount || null,
        })
        .where(eq(rounds.id, previous.id));
    }
    const [row] = await tx
      .update(rounds)
      .set({
        isActive: active,
        incompleteCloseReason: active ? null : closeReason,
        incompleteCloseMissingCount: active ? null : missingCount || null,
        updatedAt: new Date(),
        version: round.version + 1,
        changedBy: actor.id,
      })
      .where(eq(rounds.id, id))
      .returning();
    return (await roundDtos(tx, [row]))[0];
  });
}

export async function removeRound(actor: Me, id: string) {
  requireRole(actor, "ADMIN");
  await getDb().transaction(async (tx) => {
    await lockEvent(tx, actor);
    const round = await findRound(tx, id);
    if (round.isActive)
      throw new ApiError(
        409,
        "HISTORY_CONFLICT",
        "Deactivate the round before removing it.",
      );
    await assertUnscored(tx, id);
    await tx.delete(criteria).where(eq(criteria.roundId, id));
    await tx.delete(rounds).where(eq(rounds.id, id));
  });
}
