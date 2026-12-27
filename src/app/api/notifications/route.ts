import { requireActor } from "@/server/auth/session";
import { jsonPage, readListPage } from "@/server/http/pagination";
import { route } from "@/server/http/route";
import { listNotifications } from "@/server/services/notifications";

export const GET = route(async (request) => {
  const actor = await requireActor();
  const page = readListPage(request);
  return jsonPage(await listNotifications(actor, page), page);
});
