import { visibilitySchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import {
  leaderboardVisibility,
  setLeaderboardVisibility,
} from "@/server/services/leaderboard";

export const GET = protectedRoute("ADMIN", async (_request, _params, actor) =>
  jsonData(await leaderboardVisibility(actor)),
);
export const PATCH = protectedRoute(
  "ADMIN",
  async (request, _params, actor) => {
    const input = await readJson(request, visibilitySchema);
    return jsonData(await setLeaderboardVisibility(actor, input.public));
  },
);
