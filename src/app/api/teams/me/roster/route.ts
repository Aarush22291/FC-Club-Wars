import { dayQuerySchema } from "@/contracts/validation";
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { getTeamDetail } from "@/server/services/teams";

export const GET = protectedRoute("REP", async (request, _params, actor) => {
  const day = validate(
    dayQuerySchema,
    new URL(request.url).searchParams.get("day"),
  );
  const team = await getTeamDetail(actor, requireApprovedRepresentative(actor));
  return jsonData(team.rosters.find((roster) => roster.day === day));
});
