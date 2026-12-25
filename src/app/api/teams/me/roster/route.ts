import { dayQuerySchema } from "@/contracts/validation";
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readQuery, validate } from "@/server/http/validation";
import { getTeamDetail } from "@/server/services/teams";

export const GET = protectedRoute("REP", async (request, _params, actor) => {
  const teamId = requireApprovedRepresentative(actor);
  const day = validate(dayQuerySchema, readQuery(request, "day").get("day"));
  const team = await getTeamDetail(actor, teamId);
  return jsonData(team.rosters.find((roster) => roster.day === day));
});
