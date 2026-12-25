import { teamUpdateSchema } from "@/contracts/validation";
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { getTeamDetail, updateTeam } from "@/server/services/teams";

export const GET = protectedRoute("REP", async (_request, _params, actor) =>
  jsonData(await getTeamDetail(actor, requireApprovedRepresentative(actor))),
);
export const PATCH = protectedRoute("REP", async (request, _params, actor) => {
  const teamId = requireApprovedRepresentative(actor);
  const input = await readJson(request, teamUpdateSchema);
  return jsonData(await updateTeam(actor, teamId, input.name, input.version));
});
