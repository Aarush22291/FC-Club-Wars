import { idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { readListPage } from "@/server/http/pagination";
import { protectedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { getRoundCompletion } from "@/server/services/round-completion";

export const GET = protectedRoute<{ roundId: string }>(
  "ADMIN",
  async (request, params, actor) =>
    jsonData(
      await getRoundCompletion(
        actor,
        validate(idSchema, params.roundId),
        readListPage(request),
      ),
    ),
);
