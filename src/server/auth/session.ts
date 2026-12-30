import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { NEON_AUTH_SESSION_COOKIE_NAME } from "@neon/auth/server";
import type { Me } from "@/contracts/models";
import { getDb } from "@/db";
import { appUsers, teams } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { getAuth, getReadOnlyAuth } from "./neon";
import { actorFromAccount, type Identity } from "./policy";

export async function getIdentity(readOnly = false): Promise<Identity | null> {
  if (!(await cookies()).has(NEON_AUTH_SESSION_COOKIE_NAME)) return null;
  // Bypass the SDK session-data cookie so revoked and expired sessions are rechecked upstream.
  const { data, error } = await (
    readOnly ? getReadOnlyAuth() : getAuth()
  ).getSession({
    query: { disableCookieCache: "true" },
  });
  if (error && error.status !== 401 && error.status !== 403) {
    throw new ApiError(
      500,
      "INTERNAL_ERROR",
      "Authentication is temporarily unavailable.",
    );
  }
  if (!data?.user) return null;
  return { id: data.user.id, name: data.user.name, email: data.user.email };
}

export async function requireIdentity(readOnly = false): Promise<Identity> {
  const identity = await getIdentity(readOnly);
  if (!identity)
    throw new ApiError(401, "UNAUTHENTICATED", "Sign in to continue.");
  return identity;
}

export async function getActor(identity: Identity): Promise<Me> {
  const [account] = await getDb()
    .select({
      role: appUsers.role,
      permissions: appUsers.permissions,
      isActive: appUsers.isActive,
      teamId: teams.id,
      approvalStatus: teams.approvalStatus,
      approvalReason: teams.approvalReason,
      archivedAt: teams.archivedAt,
    })
    .from(appUsers)
    .leftJoin(teams, eq(teams.representativeId, appUsers.id))
    .where(eq(appUsers.id, identity.id));

  return actorFromAccount(
    identity,
    account?.role === "REP" && account.archivedAt
      ? { ...account, isActive: false }
      : account,
  );
}

export async function requireActor(readOnly = false): Promise<Me> {
  return getActor(await requireIdentity(readOnly));
}
