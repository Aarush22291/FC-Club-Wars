import { evaluationSchema, idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { permittedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { submitEvaluation } from "@/server/services/evaluations";

export const PUT = permittedRoute<{ teamId: string; roundId: string }>(
  "JUDGING",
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
