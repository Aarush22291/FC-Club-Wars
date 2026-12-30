import { jsonPage, readListPage } from "@/server/http/pagination";
import { z } from "zod";
import { permittedRoute } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { listPayments } from "@/server/services/payments";

export const GET = permittedRoute(
  "PAYMENTS",
  async (request, _params, actor) => {
    const status = validate(
      z.enum(["PENDING", "VERIFIED", "REJECTED"]).optional(),
      new URL(request.url).searchParams.get("status") ?? undefined,
    );
    const page = readListPage(request, "status");
    return jsonPage(await listPayments(actor, status, page), page);
  },
);
