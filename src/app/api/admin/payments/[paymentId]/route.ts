import { idSchema, paymentReviewSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { reviewPayment } from "@/server/services/payments";

export const PATCH = protectedRoute<{ paymentId: string }>(
  "ADMIN",
  async (request, params, actor) => {
    const input = await readJson(request, paymentReviewSchema);
    return jsonData(
      await reviewPayment(
        actor,
        validate(idSchema, params.paymentId),
        input.status,
        input.reason,
        input.version,
      ),
    );
  },
);
