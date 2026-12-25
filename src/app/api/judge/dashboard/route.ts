import { protectedRoute } from "@/server/http/route";
import { jsonData } from "@/server/http/errors";
import { judgeDashboard } from "@/server/services/judge-dashboard";

export const GET = protectedRoute("JUDGE", async (_request, _params, actor) =>
  jsonData(await judgeDashboard(actor)),
);
