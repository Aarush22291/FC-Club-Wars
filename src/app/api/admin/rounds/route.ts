import { roundCreateSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { createRound, listRounds } from "@/server/services/rounds";

export const GET = protectedRoute("ADMIN", async (_request, _params, actor) =>
  jsonData(await listRounds(actor)),
);
export const POST = protectedRoute("ADMIN", async (request, _params, actor) =>
  jsonData(
    await createRound(actor, await readJson(request, roundCreateSchema)),
    201,
  ),
);
