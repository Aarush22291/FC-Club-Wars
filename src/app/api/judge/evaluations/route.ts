import { jsonPage, readListPage } from "@/server/http/pagination";
import { idSchema } from "@/contracts/validation";
import { permittedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { judgeEvaluations } from "@/server/services/evaluations";

export const GET = permittedRoute(
  "JUDGING",
  async (request, _params, actor) => {
    const roundId = validate(
      idSchema,
      new URL(request.url).searchParams.get("roundId"),
    );
    const page = readListPage(request, "roundId");
    return jsonPage(await judgeEvaluations(actor, roundId, page), page);
  },
);
