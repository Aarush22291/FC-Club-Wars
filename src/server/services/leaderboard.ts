import "server-only";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { LeaderboardEntry, Me } from "@/contracts/models";
import { getDb } from "@/db";
import { eventSettings } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { requireRole } from "@/server/auth/policy";
import { lockEvent } from "./access";
import { rankTeams } from "./scoring";
import { logoUrl } from "./teams";

export async function leaderboardVisibility(actor: Me) {
  requireRole(actor, "ADMIN");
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

type Board = {
  public: boolean;
  entries: LeaderboardEntry[];
  updatedAt: string | null;
};
type CachedBoard = { snapshot: string; data: Board; etag: string };
let cached: CachedBoard | undefined;
const pending = new Map<string, Promise<CachedBoard>>();

function privateBoardError() {
  return new ApiError(403, "LEADERBOARD_PRIVATE", "Leaderboard not available.");
}

// PostgreSQL's MVCC snapshot identifies the visible committed transactions.
// Recheck visibility and admin access for EVERY caller, even a cache hit.
// A changed snapshot (including another process's writes) invalidates the cache.
export async function getLeaderboard(actor?: Me): Promise<CachedBoard> {
  const {
    rows: [access],
  } = await getDb().execute<{
    snapshot: string;
    allowed: boolean;
  }>(sql`
    select pg_current_snapshot()::text as snapshot,
      coalesce((select leaderboard_public from event_settings where id = 1), false)
      or ${actor?.role === "ADMIN" ? sql`exists (select 1 from app_users where id = ${actor.id} and role = 'ADMIN' and is_active)` : sql`false`} as allowed
  `);
  if (!access.allowed) throw privateBoardError();
  if (cached?.snapshot === access.snapshot) return cached;

  // Scope in-flight work to the same access context. A public requester must
  // never share a private computation if visibility changes during a read.
  const key = JSON.stringify([access.snapshot, actor?.id ?? null]);
  const existing = pending.get(key);
  if (existing) return existing;
  const load = buildLeaderboard(actor)
    .then((board) => {
      cached = board;
      return board;
    })
    .finally(() => pending.delete(key));
  pending.set(key, load);
  return load;
}

async function buildLeaderboard(actor?: Me): Promise<CachedBoard> {
  type Snapshot = {
    snapshot: string;
    public: boolean;
    allowed: boolean;
    teams: { id: string; name: string; logoKey: string | null }[];
    maximums: { id: string; maxScoreHundredths: number }[];
    totals: { teamId: string; roundId: string; scoreHundredths: number }[];
    updatedAt: Date | string | null;
  };
  // One statement provides a consistent committed snapshot, and its visibility gate runs
  // before selecting clubs or evaluation data, including after a cache miss.
  const result = await getDb().execute<Snapshot>(sql`
    with settings as (
      select coalesce(s.leaderboard_public, false) as public, s.updated_at
      from (values (1)) as singleton(id) left join event_settings s on s.id = singleton.id
    ), access as (
      select public, updated_at, public or ${actor?.role === "ADMIN" ? sql`exists (select 1 from app_users where id = ${actor.id} and role = 'ADMIN' and is_active)` : sql`false`} as allowed from settings
    ), eligible as (
      select t.id, t.name, t.logo_key, t.public_changed_at from teams t cross join access a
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
    select pg_current_snapshot()::text as snapshot, a.public, a.allowed,
      coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'logoKey', logo_key)) from eligible), '[]'::jsonb) as teams,
      coalesce((select jsonb_agg(jsonb_build_object('id', id, 'maxScoreHundredths', max_score)) from maximums), '[]'::jsonb) as maximums,
      coalesce((select jsonb_agg(jsonb_build_object('teamId', team_id, 'roundId', round_id, 'scoreHundredths', score)) from totals), '[]'::jsonb) as totals,
      case when a.allowed then greatest(a.updated_at, (select max(public_changed_at) from eligible), (select max(updated_at) from rounds), (select max(e.updated_at) from evaluations e join eligible t on t.id = e.team_id)) end as "updatedAt"
    from access a
  `);
  const snapshot = result.rows[0];
  if (!snapshot.allowed) throw privateBoardError();
  const entries = rankTeams(
    snapshot.teams.map((team) => ({
      id: team.id,
      name: team.name,
      logoUrl: logoUrl(team),
    })),
    snapshot.maximums,
    snapshot.totals,
  );
  const data = {
    public: snapshot.public,
    entries,
    updatedAt: snapshot.updatedAt
      ? new Date(snapshot.updatedAt).toISOString()
      : null,
  };
  const etag =
    '"' + createHash("sha256").update(JSON.stringify(data)).digest("hex") + '"';
  return { snapshot: snapshot.snapshot, data, etag };
}
