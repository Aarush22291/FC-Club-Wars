import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { judgeTeams } from "@/server/services/judges";

export const GET = protectedRoute("JUDGE", async (_request, _params, actor) =>
  jsonData(await judgeTeams(actor)),
);
