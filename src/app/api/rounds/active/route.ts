import { requireActor } from "@/server/auth/session";
import { jsonData } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { activeRound } from "@/server/services/rounds";

export const GET = route(async () => {
  return jsonData(await activeRound(await requireActor()));
});
