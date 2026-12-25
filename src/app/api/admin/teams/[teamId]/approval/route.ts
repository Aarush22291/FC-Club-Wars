import { approvalSchema, idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { reviewApproval } from "@/server/services/teams";

export const PATCH = protectedRoute<{ teamId: string }>(
  "ADMIN",
  async (request, params, actor) => {
    const input = await readJson(request, approvalSchema);
    return jsonData(
      await reviewApproval(
        actor,
        validate(idSchema, params.teamId),
        input.status,
        input.reason,
        input.version,
      ),
    );
  },
);
