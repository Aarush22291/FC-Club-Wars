import { evaluationSchema, idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { submitEvaluation } from "@/server/services/evaluations";

export const PUT = protectedRoute<{ teamId: string; roundId: string }>(
  "JUDGE",
  async (request, params, actor) => {
    const input = await readJson(request, evaluationSchema);
    return jsonData(
      await submitEvaluation(
        actor,
        validate(idSchema, params.teamId),
        validate(idSchema, params.roundId),
        input,
      ),
    );
  },
);
