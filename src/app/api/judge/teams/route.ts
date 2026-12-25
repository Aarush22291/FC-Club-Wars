import { jsonPage, readListPage } from "@/server/http/pagination";
import { protectedRoute } from "@/server/http/route";
import { judgeTeams } from "@/server/services/judges";

export const GET = protectedRoute("JUDGE", async (request, _params, actor) => {
  const page = readListPage(request);
  return jsonPage(await judgeTeams(actor, page), page);
});
