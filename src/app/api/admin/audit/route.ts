import { auditFiltersSchema } from "@/contracts/audit";
import { protectedRoute } from "@/server/http/route";
import { jsonPage, readListPage } from "@/server/http/pagination";
import { validate } from "@/server/http/validation";
import { listAudit } from "@/server/services/audit";

const filterKeys = [
  "resource",
  "resourceId",
  "actorId",
  "action",
  "transactionId",
] as const;

export const GET = protectedRoute("ADMIN", async (request, _params, actor) => {
  const page = readListPage(request, ...filterKeys);
  const params = new URL(request.url).searchParams;
  const filters = validate(
    auditFiltersSchema,
    Object.fromEntries(
      filterKeys.map((key) => [key, params.get(key) ?? undefined]),
    ),
  );
  return jsonPage(await listAudit(actor, filters, page), page);
});
