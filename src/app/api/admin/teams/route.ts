import { jsonPage, readListPage } from "@/server/http/pagination";
import { z } from "zod";
import { approvalStatuses } from "@/contracts/models";
import { createTeamSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { createTeam, listTeams } from "@/server/services/teams";

export const GET = protectedRoute("ADMIN", async (request, _params, actor) => {
  const status = validate(
    z.enum(approvalStatuses).optional(),
    new URL(request.url).searchParams.get("approvalStatus") ?? undefined,
  );
  const page = readListPage(request, "approvalStatus");
  return jsonPage(await listTeams(actor, status, page), page);
});
export const POST = protectedRoute("ADMIN", async (request, _params, actor) => {
  const input = await readJson(request, createTeamSchema);
  return jsonData(
    await createTeam(actor, input.name, input.representativeId),
    201,
  );
});
