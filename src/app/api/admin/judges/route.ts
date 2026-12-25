import { judgeProvisionSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { listJudges, provisionJudge } from "@/server/services/judges";

export const GET = protectedRoute("ADMIN", async (_request, _params, actor) =>
  jsonData(await listJudges(actor)),
);
export const POST = protectedRoute("ADMIN", async (request, _params, actor) => {
  const { userId } = await readJson(request, judgeProvisionSchema);
  return jsonData(await provisionJudge(actor, userId), 201);
});
