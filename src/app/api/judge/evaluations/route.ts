import { idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { judgeEvaluations } from "@/server/services/evaluations";

export const GET = protectedRoute("JUDGE", async (request, _params, actor) => {
  const roundId = validate(
    idSchema,
    new URL(request.url).searchParams.get("roundId"),
  );
  return jsonData(await judgeEvaluations(actor, roundId));
});
