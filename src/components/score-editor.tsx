"use client";

import { useConfirmation } from "@/components/confirmation";

import { useState, useRef } from "react";
import Link from "next/link";
import type { Evaluation, Round } from "@/contracts/models";
import { api, ClientApiError, jsonRequest } from "@/lib/api-client";
import { Feedback, FetchState, useApi, useMutation } from "./api-state";
import type { JudgeInitial } from "./judge-dashboard";

export function ScoreEditor({
  teamId,
  initial,
}: {
  teamId: string;
  initial?: JudgeInitial;
}) {
  const confirm = useConfirmation();
  const dirty = useRef(false);
  const [draftRevision, setDraftRevision] = useState(0);
  const source = useApi<JudgeInitial>(
    "/api/judge/dashboard",
    undefined,
    initial ? { data: initial } : undefined,
  );
  const round = source.data?.round;
  const team = source.data?.teams.find((row) => row.id === teamId);
  const saved = source.data?.evaluations.find((row) => row.teamId === teamId);
  return (
    <>
      <h1>Judge scoring</h1>
      <button
        type="button"
        disabled={source.loading}
        onClick={async () => {
          if (
            dirty.current &&
            !(await confirm("Discard unsaved scoring changes?"))
          )
            return;
          dirty.current = false;
          setDraftRevision((revision) => revision + 1);
          await source.refresh();
        }}
      >
        Refresh round and assignments
      </button>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data && !team && (
          <p>
            This team is not assigned to you.{" "}
            <Link href="/judge">Return to assigned teams</Link>
          </p>
        )}
        {source.data && !round && <p>No active round.</p>}
        {round && team && (
          <ScoreEditorSession
            key={`${round.id}-${team.id}-${draftRevision}`}
            teamId={teamId}
            teamName={team.name}
            round={round}
            saved={saved}
            source={source}
            onDirty={(value) => {
              dirty.current = value;
            }}
          />
        )}
      </FetchState>
    </>
  );
}

type ScoreSessionProps = {
  teamId: string;
  teamName: string;
  round: Round;
  saved?: Evaluation;
  onDirty: (value: boolean) => void;
};

function ScoreEditorSession({
  source,
  ...props
}: ScoreSessionProps & {
  source: ReturnType<typeof useApi<JudgeInitial>>;
}) {
  const mutation = useMutation(source.refresh);
  return (
    <>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data && (
          <ScoreForm
            key={`${props.saved?.version ?? 0}`}
            {...props}
            loading={source.loading}
            mutation={mutation}
          />
        )}
      </FetchState>
      <Feedback {...mutation} />
    </>
  );
}

function ScoreForm({
  teamId,
  teamName,
  round,
  saved,
  loading,
  mutation,
  onDirty,
}: ScoreSessionProps & {
  loading: boolean;
  mutation: ReturnType<typeof useMutation>;
}) {
  const [scores, setScores] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (saved?.scores ?? []).map((item) => [
        item.criterionId,
        String(item.score),
      ]),
    ),
  );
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
          if (
            await mutation.run(() => {
              if (
                round.criteria.some(
                  (criterion) => !scores[criterion.id]?.trim(),
                )
              )
                throw new ClientApiError(
                  422,
                  "VALIDATION_ERROR",
                  "Enter a score for every criterion.",
                );
              return api(
                `/api/judge/evaluations/${encodeURIComponent(teamId)}/${encodeURIComponent(round.id)}`,
                jsonRequest("PUT", {
                  scores: round.criteria.map((criterion) => ({
                    criterionId: criterion.id,
                    score: Number(scores[criterion.id]),
                  })),
                  ...(saved ? { version: saved.version } : {}),
                }),
              );
            })
          )
            onDirty(false);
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
              onChange={(event) => {
                onDirty(true);
                setScores((current) => ({
                  ...current,
                  [criterion.id]: event.target.value,
                }));
              }}
            />
          </label>
        ))}
        <p>Draft total: {total.toFixed(2)}</p>
        <button disabled={mutation.pending || loading}>
          {saved ? "Update evaluation" : "Submit evaluation"}
        </button>
      </form>
    </section>
  );
}
