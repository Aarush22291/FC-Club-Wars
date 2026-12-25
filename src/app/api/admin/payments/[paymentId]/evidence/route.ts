import { idSchema } from "@/contracts/validation";
import { protectedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { readEvidence } from "@/server/services/payments";

export const GET = protectedRoute<{ paymentId: string }>(
  "ADMIN",
  async (_request, params, actor) =>
    readEvidence(actor, validate(idSchema, params.paymentId)),
);
