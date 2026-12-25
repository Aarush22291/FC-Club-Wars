import { optionalActor } from "@/server/auth/optional";
import { ApiError, jsonData } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { getLeaderboard } from "@/server/services/leaderboard";

function boardResponse(
  request: Request,
  board: Awaited<ReturnType<typeof getLeaderboard>>,
) {
  const tags = request.headers
    .get("if-none-match")
    ?.split(",")
    .map((tag) => tag.trim().replace(/^W\//, ""));
  if (tags?.includes(board.etag) || tags?.includes("*")) {
    return new Response(null, {
      status: 304,
      headers: { "Cache-Control": "no-store", ETag: board.etag },
    });
  }
  const response = jsonData(board.data);
  response.headers.set("ETag", board.etag);
  return response;
}

export const GET = route(async (request) => {
  try {
    return boardResponse(request, await getLeaderboard());
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      error.code !== "LEADERBOARD_PRIVATE" ||
      !request.headers.has("cookie")
    )
      throw error;
    const actor = await optionalActor(request);
    if (actor?.role !== "ADMIN") throw error;
    return boardResponse(request, await getLeaderboard(actor));
  }
});
