"use client";

import { useState } from "react";
import type { Evaluation, Round, TeamSummary } from "@/contracts/models";
import { api, jsonRequest } from "@/lib/api-client";
import { Feedback, FetchState, useApi, useMutation } from "./api-state";

export function ScoreEditor({ teamId }: { teamId: string }) {
  const round = useApi<Round>("/api/rounds/active");
  const teams = useApi<Pick<TeamSummary, "id" | "name">[]>("/api/judge/teams");
  const evaluations = useApi<Evaluation[]>(
    round.data ? `/api/judge/evaluations?roundId=${round.data.id}` : null,
  );
  const team = teams.data?.find((row) => row.id === teamId);
  const saved = evaluations.data?.find((row) => row.teamId === teamId);
  return (
    <>
      <h1>Judge scoring</h1>
      <button
        type="button"
        onClick={() => {
          round.refresh();
          teams.refresh();
          evaluations.refresh();
        }}
      >
        Refresh round and assignments
      </button>
      <FetchState {...teams} onRetry={teams.refresh}>
        {teams.data && !team && <p>This team is not assigned to you.</p>}
      </FetchState>
      <FetchState {...round} onRetry={round.refresh}>
        {!round.loading && !round.data && !round.error && (
          <p>No active round.</p>
        )}
        {round.data && team && (
          <FetchState {...evaluations} onRetry={evaluations.refresh}>
            {evaluations.data && (
              <ScoreForm
                key={`${round.data.id}-${team.id}-${saved?.version ?? 0}`}
                teamId={teamId}
                teamName={team.name}
                round={round.data}
                saved={saved}
                reload={evaluations.refresh}
              />
            )}
          </FetchState>
        )}
      </FetchState>
    </>
  );
}

function ScoreForm({
  teamId,
  teamName,
  round,
  saved,
  reload,
}: {
  teamId: string;
  teamName: string;
  round: Round;
  saved?: Evaluation;
  reload: () => void;
}) {
  const [scores, setScores] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (saved?.scores ?? []).map((item) => [
        item.criterionId,
        String(item.score),
      ]),
    ),
  );
  const mutation = useMutation(reload);
  const total = Object.values(scores).reduce(
    (sum, value) => sum + (Number(value) || 0),
    0,
  );
  return (
    <section>
      <h2>
        {teamName} — {round.name}
      </h2>
      {saved && <p>Last saved: {new Date(saved.updatedAt).toLocaleString()}</p>}
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          await mutation.run(() =>
            api(
              `/api/judge/evaluations/${teamId}/${round.id}`,
              jsonRequest("PUT", {
                scores: round.criteria.map((criterion) => ({
                  criterionId: criterion.id,
                  score: Number(scores[criterion.id]),
                })),
                ...(saved ? { version: saved.version } : {}),
              }),
            ),
          );
        }}
      >
        {round.criteria.map((criterion) => (
          <label key={criterion.id}>
            {criterion.name} (max {criterion.maxScore})
            <input
              type="number"
              min={0}
              max={criterion.maxScore}
              step="0.01"
              required
              value={scores[criterion.id] ?? ""}
              onChange={(event) =>
                setScores((current) => ({
                  ...current,
                  [criterion.id]: event.target.value,
                }))
              }
            />
          </label>
        ))}
        <p>Draft total: {total.toFixed(2)}</p>
        <button disabled={mutation.pending}>
          {saved ? "Update evaluation" : "Submit evaluation"}
        </button>
        <Feedback {...mutation} />
      </form>
    </section>
  );
}
