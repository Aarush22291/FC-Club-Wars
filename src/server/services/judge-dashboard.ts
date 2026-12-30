import "server-only";
import { and, eq } from "drizzle-orm";
import type { JudgeDashboard, Me } from "@/contracts/models";
import { getDb } from "@/db";
import { rounds, evaluations } from "@/db/schema";
import { requirePermission } from "@/server/auth/policy";
import { roundDtos } from "./rounds";
import { judgeTeams } from "./judges";
import { evaluationDtos } from "./evaluations";

export async function judgeDashboard(actor: Me): Promise<JudgeDashboard> {
  requirePermission(actor, "JUDGING");
  return getDb().transaction(
    async (tx) => {
      const [round] = await roundDtos(
        tx,
        await tx.select().from(rounds).where(eq(rounds.isActive, true)),
      );
      const teams = await judgeTeams(actor, undefined, tx);
      const scored = round
        ? await evaluationDtos(
            tx,
            await tx
              .select()
              .from(evaluations)
              .where(
                and(
                  eq(evaluations.judgeId, actor.id),
                  eq(evaluations.roundId, round.id),
                ),
              ),
          )
        : [];
      return { round: round ?? null, teams, evaluations: scored };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
