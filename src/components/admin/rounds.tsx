"use client";

import { useConfirmation } from "@/components/confirmation";

import { useState } from "react";
import type { Round } from "@/contracts/models";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { api, jsonRequest } from "@/lib/api-client";

type CriterionDraft = { name: string; maxScore: number };
function CriteriaFields({
  initial = [{ name: "", maxScore: 10 }],
  disabled = false,
}: {
  initial?: CriterionDraft[];
  disabled?: boolean;
}) {
  const [rows, setRows] = useState(initial);
  return (
    <fieldset disabled={disabled}>
      <legend>Evaluation criteria</legend>
      {rows.map((row, i) => (
        <div className="row" key={i}>
          <label>
            Criterion {i + 1} name{" "}
            <input
              name="criterionName"
              required
              maxLength={120}
              value={row.name}
              onChange={(e) =>
                setRows((current) =>
                  current.map((item, index) =>
                    index === i ? { ...item, name: e.target.value } : item,
                  ),
                )
              }
            />
          </label>
          <label>
            Maximum score{" "}
            <input
              name="criterionMax"
              type="number"
              min="0.01"
              max="1000000"
              step="0.01"
              required
              value={row.maxScore || ""}
              onChange={(e) =>
                setRows((current) =>
                  current.map((item, index) =>
                    index === i
                      ? { ...item, maxScore: Number(e.target.value) }
                      : item,
                  ),
                )
              }
            />
          </label>
          <button
            type="button"
            disabled={rows.length === 1}
            onClick={() =>
              setRows((current) => current.filter((_, index) => index !== i))
            }
          >
            Remove criterion
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={rows.length >= 100}
        onClick={() =>
          setRows((current) => [...current, { name: "", maxScore: 10 }])
        }
      >
        Add criterion
      </button>
    </fieldset>
  );
}
function criteriaFrom(form: FormData) {
  const maxima = form.getAll("criterionMax");
  return form.getAll("criterionName").map((name, index) => ({
    name: String(name).trim(),
    maxScore: Number(maxima[index]),
  }));
}
export function RoundsPage({ initial }: { initial?: Round[] }) {
  const source = useApi<Round[]>(
    "/api/admin/rounds",
    undefined,
    initial ? { data: initial } : undefined,
  );
  const create = useMutation(source.refresh);
  const [formVersion, setFormVersion] = useState(0);
  const active = source.data?.find((round) => round.isActive);
  return (
    <>
      <h1>Rounds</h1>
      <section>
        <h2>Configure a round</h2>
        <form
          key={formVersion}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            if (
              await create.run(() =>
                api(
                  "/api/admin/rounds",
                  jsonRequest("POST", {
                    name: form.get("name"),
                    order: Number(form.get("order")),
                    criteria: criteriaFrom(form),
                  }),
                ),
              )
            )
              setFormVersion((v) => v + 1);
          }}
        >
          <fieldset disabled={create.pending}>
            <label>
              Name <input name="name" required maxLength={120} />
            </label>
            <label>
              Order{" "}
              <input name="order" type="number" min={1} max={10000} required />
            </label>
            <CriteriaFields />
            <button>Create round</button>
          </fieldset>
        </form>
        <Feedback {...create} />
      </section>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data?.length === 0 && <p>No rounds configured.</p>}
        {source.data?.map((round) => (
          <RoundEditor
            key={round.id}
            round={round}
            active={active}
            refresh={source.refresh}
            loading={source.loading}
          />
        ))}
      </FetchState>
    </>
  );
}
function RoundEditor({
  round,
  active,
  refresh,
  loading,
}: {
  round: Round;
  active?: Round;
  refresh: () => Promise<void>;
  loading: boolean;
}) {
  const confirm = useConfirmation();
  const activation = useMutation(refresh);
  const edit = useMutation(refresh);
  const remove = useMutation(refresh);
  const [replace, setReplace] = useState(false);
  const busy = loading || activation.pending || edit.pending || remove.pending;
  return (
    <section>
      <h2>
        {round.order}. {round.name}
      </h2>
      <p>{round.isActive ? "Active" : "Inactive"}</p>
      <ul>
        {round.criteria.map((criterion) => (
          <li key={criterion.id}>
            {criterion.name} · {criterion.maxScore}
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          if (
            await confirm(
              round.isActive
                ? "Deactivate this round?"
                : "Switch the active round?",
            )
          )
            void activation.run(() =>
              api(
                `/api/admin/rounds/${round.id}/${round.isActive ? "deactivate" : "activate"}`,
                jsonRequest("POST", {
                  version: round.version,
                  expectedActive: active
                    ? { id: active.id, version: active.version }
                    : null,
                }),
              ),
            );
        }}
      >
        {round.isActive ? "Deactivate" : "Activate"}
      </button>
      <Feedback {...activation} />
      <form
        key={round.version}
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          if (
            await edit.run(() =>
              api(
                `/api/admin/rounds/${round.id}`,
                jsonRequest("PATCH", {
                  name: form.get("name"),
                  order: Number(form.get("order")),
                  ...(replace && !round.isActive
                    ? { criteria: criteriaFrom(form) }
                    : {}),
                  version: round.version,
                }),
              ),
            )
          )
            setReplace(false);
        }}
      >
        <fieldset disabled={busy}>
          <legend>Edit round</legend>
          <label>
            Name{" "}
            <input
              name="name"
              defaultValue={round.name}
              required
              maxLength={120}
            />
          </label>
          <label>
            Order{" "}
            <input
              name="order"
              type="number"
              min={1}
              max={10000}
              defaultValue={round.order}
              required
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={replace && !round.isActive}
              disabled={round.isActive}
              onChange={(event) => setReplace(event.target.checked)}
            />{" "}
            Replace criteria (inactive and unscored rounds only)
          </label>
          {replace && !round.isActive && (
            <CriteriaFields initial={round.criteria} />
          )}
          <button>Save changes</button>
        </fieldset>
      </form>
      <Feedback {...edit} />
      <button
        type="button"
        disabled={round.isActive || busy}
        onClick={async () => {
          if (await confirm("Remove this unscored round?"))
            void remove.run(() =>
              api(`/api/admin/rounds/${round.id}`, jsonRequest("DELETE")),
            );
        }}
      >
        Remove round
      </button>
      <Feedback {...remove} />
    </section>
  );
}
