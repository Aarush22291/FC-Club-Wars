import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Me } from "@/contracts/models";
import { getDb } from "@/db";
import { eventSettings } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { requireRole } from "@/server/auth/policy";
import { lockEvent } from "./access";
import { rankTeams } from "./scoring";
import { logoUrl } from "./teams";

export async function leaderboardVisibility() {
  const [settings] = await getDb()
    .select({ public: eventSettings.leaderboardPublic })
    .from(eventSettings)
    .where(eq(eventSettings.id, 1));
  return { public: settings?.public ?? false };
}

export async function setLeaderboardVisibility(actor: Me, visible: boolean) {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockEvent(tx, actor);
    const [saved] = await tx
      .update(eventSettings)
      .set({ leaderboardPublic: visible, updatedAt: new Date() })
      .where(eq(eventSettings.id, 1))
      .returning();
    return { public: saved.leaderboardPublic };
  });
}

export async function getLeaderboard(actor?: Me) {
  type Snapshot = {
    public: boolean;
    allowed: boolean;
    teams: { id: string; name: string; logoKey: string | null }[];
    maximums: { id: string; maxScoreHundredths: number }[];
    totals: { teamId: string; roundId: string; scoreHundredths: number }[];
    updatedAt: Date | string | null;
  };
  // One statement provides a consistent committed snapshot, and its visibility gate runs
  // before selecting clubs or evaluation data. Avoid extra DB network round trips for polling.
  const result = await getDb().execute<Snapshot>(sql`
    with settings as (
      select coalesce((select leaderboard_public from event_settings where id = 1), false) as public,
        (select updated_at from event_settings where id = 1) as updated_at
    ), access as (
      select public, updated_at, public or exists (
        select 1 from app_users where id = ${actor?.id ?? null} and role = 'ADMIN' and is_active
      ) as allowed from settings
    ), eligible as (
      select t.id, t.name, t.logo_key from teams t cross join access a
      where a.allowed and t.approval_status = 'APPROVED' and t.archived_at is null
    ), maximums as (
      select r.id, coalesce(sum(c.max_score_hundredths), 0) as max_score
      from rounds r cross join access a left join criteria c on c.round_id = r.id
      where a.allowed group by r.id
    ), totals as (
      select e.team_id, e.round_id, sum(c.score_hundredths) as score
      from evaluations e join criterion_scores c on c.evaluation_id = e.id join eligible t on t.id = e.team_id
      group by e.id, e.team_id, e.round_id
    )
    select a.public, a.allowed,
      coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'logoKey', logo_key)) from eligible), '[]'::jsonb) as teams,
      coalesce((select jsonb_agg(jsonb_build_object('id', id, 'maxScoreHundredths', max_score)) from maximums), '[]'::jsonb) as maximums,
      coalesce((select jsonb_agg(jsonb_build_object('teamId', team_id, 'roundId', round_id, 'scoreHundredths', score)) from totals), '[]'::jsonb) as totals,
      case when a.allowed then greatest(a.updated_at, (select max(updated_at) from teams), (select max(updated_at) from rounds), (select max(updated_at) from evaluations)) end as "updatedAt"
    from access a
  `);
  const snapshot = result.rows[0];
  if (!snapshot.allowed)
    throw new ApiError(
      403,
      "LEADERBOARD_PRIVATE",
      "Leaderboard not available.",
    );
  const entries = rankTeams(
    snapshot.teams.map((team) => ({
      id: team.id,
      name: team.name,
      logoUrl: logoUrl(team),
    })),
    snapshot.maximums,
    snapshot.totals,
  );
  return {
    public: snapshot.public,
    entries,
    updatedAt: snapshot.updatedAt
      ? new Date(snapshot.updatedAt).toISOString()
      : null,
  };
}
