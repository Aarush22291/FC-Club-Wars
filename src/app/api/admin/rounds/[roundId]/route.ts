import { idSchema, roundUpdateSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { removeRound, updateRound } from "@/server/services/rounds";

export const PATCH = protectedRoute<{ roundId: string }>(
  "ADMIN",
  async (request, params, actor) =>
    jsonData(
      await updateRound(
        actor,
        validate(idSchema, params.roundId),
        await readJson(request, roundUpdateSchema),
      ),
    ),
);
export const DELETE = protectedRoute<{ roundId: string }>(
  "ADMIN",
  async (_request, params, actor) => {
    await removeRound(actor, validate(idSchema, params.roundId));
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  },
);
