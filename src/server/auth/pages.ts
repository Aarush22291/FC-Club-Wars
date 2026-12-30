import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { ApiError } from "@/server/http/errors";
import { dashboardPath, hasPermission } from "./policy";
import { requireActor } from "./session";

export const pageActor = cache(async () => {
  try {
    return await requireActor(true);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect("/login");
      if (error.status === 403) redirect("/access-denied");
    }
    throw error;
  }
});

export async function requireDashboardPage(
  path: ReturnType<typeof dashboardPath>,
) {
  const actor = await pageActor();
  const destination = dashboardPath(actor);
  if (destination !== path) redirect(destination);
  return actor;
}

export async function requireJudgingPage() {
  const actor = await pageActor();
  if (!hasPermission(actor, "JUDGING")) redirect(dashboardPath(actor));
  return actor;
}
