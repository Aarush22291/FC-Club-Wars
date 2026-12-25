import { z } from "zod";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { listPayments } from "@/server/services/payments";

export const GET = protectedRoute("ADMIN", async (request, _params, actor) => {
  const status = validate(
    z.enum(["PENDING", "VERIFIED", "REJECTED"]).optional(),
    new URL(request.url).searchParams.get("status") ?? undefined,
  );
  return jsonData(await listPayments(actor, status));
});
