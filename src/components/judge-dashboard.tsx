"use client";

import Link from "next/link";
import type { Evaluation, Round, TeamSummary } from "@/contracts/models";
import { FetchState, useApi } from "./api-state";

export function JudgeDashboard() {
  const round = useApi<Round>("/api/rounds/active");
  const teams =
    useApi<Pick<TeamSummary, "id" | "name" | "logoUrl">[]>("/api/judge/teams");
  const evaluations = useApi<Evaluation[]>(
    round.data ? `/api/judge/evaluations?roundId=${round.data.id}` : null,
  );
  return (
    <>
      <FetchState {...round} onRetry={round.refresh}>
        {!round.loading && !round.data && !round.error && (
          <p>No active round.</p>
        )}
        {round.data && <h2>{round.data.name}</h2>}
        <button
          type="button"
          onClick={() => {
            round.refresh();
            teams.refresh();
            evaluations.refresh();
          }}
        >
          Refresh
        </button>
      </FetchState>
      <FetchState {...teams} onRetry={teams.refresh}>
        {teams.data?.length === 0 && <p>No assigned teams.</p>}
        {teams.data?.map((team) => (
          <p key={team.id}>
            {round.data ? (
              <Link href={`/judge/teams/${team.id}`}>{team.name}</Link>
            ) : (
              team.name
            )}{" "}
            ·{" "}
            {evaluations.data?.some((item) => item.teamId === team.id)
              ? "Submitted"
              : "Not scored"}
          </p>
        ))}
      </FetchState>
    </>
  );
}
