import type { Approval, Me, Role, StaffPermission } from "@/contracts/models";
import { ApiError } from "@/server/http/errors";

export type Identity = { id: string; name: string; email: string };
export type AccountAccess = {
  role: Role;
  permissions?: StaffPermission[];
  isActive: boolean;
  teamId: string | null;
  approvalStatus: Approval | null;
  approvalReason?: string | null;
};

export function actorFromAccount(
  identity: Identity,
  account: AccountAccess | undefined,
): Me {
  if (!account?.isActive)
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Your Club Wars access is not available.",
    );

  const me: Me = { id: identity.id, name: identity.name, role: account.role };
  if (account.role === "STAFF") me.permissions = account.permissions ?? [];
  if (account.role === "REP") {
    if (!account.teamId || !account.approvalStatus) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Your Club Wars access is not available.",
      );
    }
    me.teamId = account.teamId;
    me.approvalStatus = account.approvalStatus;
    if (account.approvalStatus === "REJECTED" && account.approvalReason)
      me.approvalReason = account.approvalReason;
  }
  return me;
}

export function requireRole(actor: Me, role: Role): void {
  if (actor.role !== role)
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You do not have access to this operation.",
    );
}

export function hasPermission(actor: Me, permission: StaffPermission): boolean {
  if (actor.role === "ADMIN") return permission !== "JUDGING";
  if (actor.role === "JUDGE") return permission === "JUDGING";
  return (
    actor.role === "STAFF" && Boolean(actor.permissions?.includes(permission))
  );
}

export function requirePermission(actor: Me, permission: StaffPermission) {
  if (!hasPermission(actor, permission))
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You do not have access to this operation.",
    );
}

export function requireApprovedRepresentative(actor: Me): string {
  requireRole(actor, "REP");
  if (actor.approvalStatus !== "APPROVED" || !actor.teamId) {
    throw new ApiError(
      403,
      "APPROVAL_REQUIRED",
      "Your registration must be approved.",
    );
  }
  return actor.teamId;
}

export function requireTeamOwner(actor: Me, teamId: string): void {
  if (requireApprovedRepresentative(actor) !== teamId) {
    throw new ApiError(404, "NOT_FOUND", "Team not found.");
  }
}

export function dashboardPath(
  actor: Me,
): "/admin" | "/judge" | "/staff" | "/team" | "/pending" {
  if (actor.role === "ADMIN") return "/admin";
  if (actor.role === "JUDGE") return "/judge";
  if (actor.role === "STAFF") return "/staff";
  return actor.approvalStatus === "APPROVED" && actor.teamId
    ? "/team"
    : "/pending";
}
