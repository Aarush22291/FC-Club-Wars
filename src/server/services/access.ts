import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Me, StaffPermission } from "@/contracts/models";
import { getDb } from "@/db";
import { appUsers, eventSettings, teams } from "@/db/schema";
import { requirePermission } from "@/server/auth/policy";
import { ApiError } from "@/server/http/errors";

export type Db = ReturnType<typeof getDb>;
export type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Reader = Db | Transaction;

export async function lockActor(tx: Transaction, actor: Me) {
  const [current] = await tx
    .select()
    .from(appUsers)
    .where(eq(appUsers.id, actor.id))
    .for("share");
  if (
    !current?.isActive ||
    current.role !== actor.role ||
    (actor.role === "STAFF" &&
      (current.permissions.length !== (actor.permissions?.length ?? 0) ||
        current.permissions.some(
          (permission) => !actor.permissions?.includes(permission),
        )))
  )
    throw new ApiError(403, "FORBIDDEN", "Your access has changed.");
  // Audit triggers use transaction-local settings. Values are set only after
  // rechecking the authenticated application's active account and role.
  await tx.execute(sql`
    select set_config('club_wars.actor_id', ${current.id}, true),
           set_config('club_wars.actor_role', ${current.role}, true)
  `);
}

export function checkVersion(actual: number, expected: number | undefined) {
  if (expected !== undefined && expected !== actual)
    throw new ApiError(
      409,
      "VERSION_CONFLICT",
      "This record has changed. Reload and retry.",
    );
}

export async function lockTeam(
  tx: Transaction,
  actor: Me,
  teamId: string,
  version?: number,
  delegatedPermission?: StaffPermission,
) {
  await lockActor(tx, actor);
  const [team] = await tx
    .select()
    .from(teams)
    .where(eq(teams.id, teamId))
    .for("update");
  if (
    !team ||
    team.archivedAt ||
    (actor.role === "REP" && team.representativeId !== actor.id)
  ) {
    throw new ApiError(404, "NOT_FOUND", "Team not found.");
  }
  if (actor.role === "STAFF" && delegatedPermission)
    requirePermission(actor, delegatedPermission);
  else if (actor.role !== "ADMIN" && actor.role !== "REP")
    throw new ApiError(403, "FORBIDDEN", "Team access denied.");
  if (actor.role === "REP" && team.approvalStatus !== "APPROVED")
    throw new ApiError(
      403,
      "APPROVAL_REQUIRED",
      "Your registration must be approved.",
    );
  checkVersion(team.version, version);
  return team;
}

export async function bumpTeam(
  tx: Transaction,
  team: typeof teams.$inferSelect,
) {
  await tx
    .update(teams)
    .set({ version: team.version + 1, updatedAt: new Date() })
    .where(eq(teams.id, team.id));
}

export function isUniqueViolation(error: unknown) {
  const cause = error instanceof Error && error.cause ? error.cause : error;
  return (
    typeof cause === "object" &&
    cause !== null &&
    "code" in cause &&
    cause.code === "23505"
  );
}

export async function lockEvent(
  tx: Transaction,
  actor: Me,
  mode: "update" | "share" = "update",
) {
  const [settings] = await tx
    .select()
    .from(eventSettings)
    .where(eq(eventSettings.id, 1))
    .for(mode);
  if (!settings)
    throw new Error("Event settings migration has not been applied.");
  await lockActor(tx, actor);
  return settings;
}
