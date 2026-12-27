import { notificationCreateSchema } from "@/contracts/notifications";
import { jsonData } from "@/server/http/errors";
import { jsonPage, readListPage } from "@/server/http/pagination";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import {
  createNotification,
  listAdminNotifications,
} from "@/server/services/notifications";

export const GET = protectedRoute("ADMIN", async (request, _params, actor) => {
  const page = readListPage(request);
  return jsonPage(await listAdminNotifications(actor, page), page);
});

export const POST = protectedRoute("ADMIN", async (request, _params, actor) => {
  const input = await readJson(request, notificationCreateSchema);
  return jsonData(await createNotification(actor, input), 201);
});
