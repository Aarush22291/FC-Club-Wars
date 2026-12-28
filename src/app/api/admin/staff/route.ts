import { staffCreateSchema } from "@/contracts/staff";
import { jsonData } from "@/server/http/errors";
import { jsonPage, readListPage } from "@/server/http/pagination";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { listStaff, provisionStaff } from "@/server/services/staff";

export const GET = protectedRoute("ADMIN", async (request, _params, actor) => {
  const page = readListPage(request);
  return jsonPage(await listStaff(actor, page), page);
});
export const POST = protectedRoute("ADMIN", async (request, _params, actor) =>
  jsonData(
    await provisionStaff(actor, await readJson(request, staffCreateSchema)),
    201,
  ),
);
