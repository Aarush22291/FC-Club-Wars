import "server-only";
import { sql } from "drizzle-orm";
import type { RoundCompletion } from "@/contracts/round-completion";
import type { Me } from "@/contracts/models";
import { getDb } from "@/db";
import { requireRole } from "@/server/auth/policy";
import { ApiError } from "@/server/http/errors";
import type { ListPage } from "@/server/http/pagination";
import { lockEvent, type Transaction } from "./access";

// The matching assignment and every configured criterion must be present.
// One statement provides a consistent count and page under the event lock.
export async function completionForRound(
  tx: Transaction,
  roundId: string,
  offset: number,
  limit: number,
): Promise<RoundCompletion> {
  const {
    rows: [result],
  } = await tx.execute<Omit<RoundCompletion, "roundId" | "nextOffset">>(sql`
    with eligible as (
      select t.id as "teamId", t.name as "teamName", a.judge_id as "judgeId",
        case when a.judge_id is null then 'UNASSIGNED'
          when e.id is null then 'MISSING_EVALUATION'
          when exists (select 1 from criteria c where c.round_id = ${roundId}::uuid
            and not exists (select 1 from criterion_scores s where s.evaluation_id = e.id and s.criterion_id = c.id))
            then 'INCOMPLETE_EVALUATION'
          else null end as reason
      from teams t left join judge_assignments a on a.team_id=t.id
      left join evaluations e on e.team_id=t.id and e.judge_id=a.judge_id and e.round_id=${roundId}::uuid
      where t.approval_status='APPROVED' and t.archived_at is null
    ), missing as (
      select * from eligible where reason is not null order by "teamName", "teamId" limit ${limit} offset ${offset}
    )
    select count(*)::int as "requiredCount", count(*) filter(where reason is null)::int as "completedCount",
      count(*) filter(where reason is not null)::int as "missingCount",
      coalesce((select jsonb_agg(to_jsonb(missing) order by "teamName", "teamId") from missing), '[]'::jsonb) as missing
    from eligible
  `);
  return {
    ...result,
    roundId,
    nextOffset:
      limit && offset + limit < result.missingCount ? offset + limit : null,
  };
}

export async function getRoundCompletion(
  actor: Me,
  roundId: string,
  page: ListPage,
): Promise<RoundCompletion> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor, "share");
    const { rows } = await tx.execute(
      sql`select id from rounds where id=${roundId}::uuid`,
    );
    if (!rows.length) throw new ApiError(404, "NOT_FOUND", "Round not found.");
    return completionForRound(tx, roundId, page.offset, page.limit);
  });
}
