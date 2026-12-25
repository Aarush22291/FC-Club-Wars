import { activationSchema, idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { setRoundActive } from "@/server/services/rounds";

export const POST = protectedRoute<{ roundId: string }>(
  "ADMIN",
  async (request, params, actor) =>
    jsonData(
      await setRoundActive(
        actor,
        validate(idSchema, params.roundId),
        false,
        await readJson(request, activationSchema),
      ),
    ),
);
