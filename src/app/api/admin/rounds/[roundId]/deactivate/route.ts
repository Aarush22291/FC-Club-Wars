import { idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { setRoundActive } from "@/server/services/rounds";

export const POST = protectedRoute<{ roundId: string }>(
  "ADMIN",
  async (_request, params, actor) =>
    jsonData(
      await setRoundActive(actor, validate(idSchema, params.roundId), false),
    ),
);
