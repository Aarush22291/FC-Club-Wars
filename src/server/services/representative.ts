import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Me } from "@/contracts/models";
import type {
  Representative,
  RepresentativeReassignmentInput,
} from "@/contracts/recovery";
import { getDb } from "@/db";
import { appUsers, teams } from "@/db/schema";
import { requireRole } from "@/server/auth/policy";
import { providerIdentity } from "@/server/auth/provider-identity";
import { ApiError } from "@/server/http/errors";
import { checkVersion, isUniqueViolation, lockActor, lockTeam } from "./access";

export async function getRepresentative(
  actor: Me,
  teamId: string,
): Promise<Representative> {
  requireRole(actor, "ADMIN");
  return getDb().transaction(async (tx) => {
    await lockActor(tx, actor);
    const [team] = await tx
      .select({ representativeId: teams.representativeId, version: teams.version })
      .from(teams)
      .where(and(eq(teams.id, teamId), isNull(teams.archivedAt)));
    if (!team) throw new ApiError(404, "NOT_FOUND", "Team not found.");
    return team;
  });
}

function unavailableIdentity() {
  return new ApiError(
    409,
    "DUPLICATE_RESOURCE",
    "The replacement representative account is unavailable.",
  );
}

export async function reassignRepresentative(
  actor: Me,
  teamId: string,
  input: RepresentativeReassignmentInput,
): Promise<Representative> {
  requireRole(actor, "ADMIN");
  const nextId = input.representativeId;
  if (nextId === actor.id) throw unavailableIdentity();
  try {
    return await getDb().transaction(async (tx) => {
      await lockActor(tx, actor);
      // Read the current owner before taking any team row lock. Existing REP
      // mutations acquire their account lock before their team lock.
      const [initial] = await tx
        .select()
        .from(teams)
        .where(and(eq(teams.id, teamId), isNull(teams.archivedAt)));
      if (!initial) throw new ApiError(404, "NOT_FOUND", "Team not found.");
      checkVersion(initial.version, input.version);
      const oldId = initial.representativeId;
      if (nextId === oldId) throw unavailableIdentity();
      const identity = await providerIdentity(tx, nextId);
      if (identity.id !== nextId)
        throw new ApiError(404, "NOT_FOUND", "Identity not found.");

      // The same insert protocol as registration safely resolves simultaneous
      // registration and provisioning. Reject staff before taking an account
      // row lock to avoid an upgrade of another administrator's share lock.
      await tx.execute(
        sql`insert into app_users (id, role) values (${nextId}, 'REP') on conflict do nothing`,
      );
      const [target] = await tx
        .select()
        .from(appUsers)
        .where(eq(appUsers.id, nextId));
      if (target?.role !== "REP" || !target.isActive)
        throw unavailableIdentity();

      // Take both account row locks in database ID order before the team lock.
      // A representative operation already holding its account share lock can
      // finish before the transfer, but cannot start another after revocation.
      const accounts = await tx
        .select()
        .from(appUsers)
        .where(inArray(appUsers.id, [oldId, nextId]))
        .orderBy(asc(appUsers.id))
        .for("update");
      const oldAccount = accounts.find((account) => account.id === oldId);
      const nextAccount = accounts.find((account) => account.id === nextId);
      if (
        oldAccount?.role !== "REP" ||
        nextAccount?.role !== "REP" ||
        !nextAccount.isActive
      )
        throw unavailableIdentity();

      const team = await lockTeam(tx, actor, teamId, input.version);
      if (team.representativeId !== oldId)
        throw new ApiError(
          409,
          "VERSION_CONFLICT",
          "This record has changed. Reload and retry.",
        );
      // Even archived teams retain their unique link to their former account.
      // Never move a representative from another team or reclaim its identity.
      const [existing] = await tx
        .select({ id: teams.id })
        .from(teams)
        .where(eq(teams.representativeId, nextId));
      if (existing) throw unavailableIdentity();

      const now = new Date();
      const [updated] = await tx
        .update(teams)
        .set({
          representativeId: nextId,
          version: team.version + 1,
          updatedAt: now,
        })
        .where(eq(teams.id, teamId))
        .returning({
          representativeId: teams.representativeId,
          version: teams.version,
        });
      await tx
        .update(appUsers)
        .set({ isActive: false, updatedAt: now })
        .where(eq(appUsers.id, oldId));
      return updated;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw unavailableIdentity();
    throw error;
  }
}
