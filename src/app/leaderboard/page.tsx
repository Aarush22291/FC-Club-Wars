import { getLeaderboard } from "@/server/services/leaderboard";
import { ApiError } from "@/server/http/errors";
import { Leaderboard } from "@/components/leaderboard";
export const dynamic = "force-dynamic";
export default async function LeaderboardPage() {
  const board = await getLeaderboard().catch((error) => {
    if (error instanceof ApiError && error.code === "LEADERBOARD_PRIVATE")
      return undefined;
    throw error;
  });
  return (
    <>
      <h1>Leaderboard</h1>
      <Leaderboard initial={board?.data} />
    </>
  );
}
