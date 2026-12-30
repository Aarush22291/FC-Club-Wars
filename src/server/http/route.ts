import "server-only";
import type { Me, Role, StaffPermission } from "@/contracts/models";
import { requireRole, requirePermission } from "@/server/auth/policy";
import { requireActor } from "@/server/auth/session";
import { getAppOrigin } from "@/server/env";
import { assertMutationOrigin } from "./origin";
import { errorResponse } from "./errors";

type RouteContext<P extends Record<string, string>> = { params: Promise<P> };

export function route<P extends Record<string, string> = Record<string, never>>(
  handler: (request: Request, params: P) => Promise<Response>,
) {
  return async (request: Request, context: RouteContext<P>) => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method))
        assertMutationOrigin(request, getAppOrigin());
      return await handler(request, await context.params);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export function protectedRoute<
  P extends Record<string, string> = Record<string, never>,
>(
  role: Role,
  handler: (request: Request, params: P, actor: Me) => Promise<Response>,
) {
  return route<P>(async (request, params) => {
    const actor = await requireActor();
    requireRole(actor, role);
    return handler(request, params, actor);
  });
}

export function permittedRoute<
  P extends Record<string, string> = Record<string, never>,
>(
  permission: StaffPermission,
  handler: (request: Request, params: P, actor: Me) => Promise<Response>,
) {
  return route<P>(async (request, params) => {
    const actor = await requireActor();
    requirePermission(actor, permission);
    return handler(request, params, actor);
  });
}
