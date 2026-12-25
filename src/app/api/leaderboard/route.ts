import { optionalActor } from "@/server/auth/optional";
import { ApiError, jsonData } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { getLeaderboard } from "@/server/services/leaderboard";

export const GET = route(async (request) => {
  try {
    return jsonData(await getLeaderboard());
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      error.code !== "LEADERBOARD_PRIVATE" ||
      !request.headers.has("cookie")
    )
      throw error;
    const actor = await optionalActor(request);
    if (actor?.role !== "ADMIN") throw error;
    return jsonData(await getLeaderboard(actor));
  }
});
