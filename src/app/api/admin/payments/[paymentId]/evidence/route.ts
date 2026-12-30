import { idSchema } from "@/contracts/validation";
import { permittedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { readEvidence } from "@/server/services/payments";

export const GET = permittedRoute<{ paymentId: string }>(
  "PAYMENTS",
  async (_request, params, actor) =>
    readEvidence(actor, validate(idSchema, params.paymentId)),
);
