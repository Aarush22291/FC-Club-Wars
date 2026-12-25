import { authIdSchema } from "@/contracts/validation";
import { protectedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { revokeJudge } from "@/server/services/judges";

export const DELETE = protectedRoute<{ judgeId: string }>(
  "ADMIN",
  async (_request, params, actor) => {
    await revokeJudge(actor, validate(authIdSchema, params.judgeId));
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  },
);
