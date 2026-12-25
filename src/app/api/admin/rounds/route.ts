import { jsonPage, readListPage } from "@/server/http/pagination";
import { roundCreateSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { createRound, listRounds } from "@/server/services/rounds";

export const GET = protectedRoute("ADMIN", async (request, _params, actor) => {
  const page = readListPage(request);
  return jsonPage(await listRounds(actor, page), page);
});
export const POST = protectedRoute("ADMIN", async (request, _params, actor) =>
  jsonData(
    await createRound(actor, await readJson(request, roundCreateSchema)),
    201,
  ),
);
