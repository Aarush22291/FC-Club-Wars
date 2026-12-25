"use client";
import Link from "next/link";
import type { Evaluation, Round, TeamSummary } from "@/contracts/models";
import { FetchState, useApi } from "./api-state";
import { ClubLogo } from "./club-logo";
type Team = Pick<TeamSummary, "id" | "name" | "logoUrl">;
export type JudgeInitial = {
  round: Round | null;
  teams: Team[];
  evaluations: Evaluation[];
};

export function JudgeDashboard({ initial }: { initial?: JudgeInitial }) {
  const source = useApi<JudgeInitial>(
    "/api/judge/dashboard",
    undefined,
    initial ? { data: initial } : undefined,
  );
  const round = source.data?.round;
  const submitted = new Set(
    source.data?.evaluations.map((item) => item.teamId),
  );
  return (
    <>
      <button
        type="button"
        onClick={() => void source.refresh()}
        disabled={source.loading}
      >
        Refresh
      </button>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data && !round && <p>No active round.</p>}
        {round && <h2>{round.name}</h2>}
        {source.data?.teams.length === 0 && <p>No assigned teams.</p>}
        {source.data && source.data.teams.length > 0 && (
          <ul>
            {source.data.teams.map((team) => (
              <li key={team.id}>
                {team.logoUrl && (
                  <ClubLogo src={team.logoUrl} alt="" size={32} />
                )}{" "}
                {round ? (
                  <Link href={`/judge/teams/${team.id}`}>{team.name}</Link>
                ) : (
                  team.name
                )}
                {round && (
                  <>
                    {" "}
                    ·{" "}
                    {source.loading
                      ? "Loading status…"
                      : submitted.has(team.id)
                        ? "Submitted"
                        : "Not scored"}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </FetchState>
    </>
  );
}
