"use client";

import type { Round } from "@/contracts/models";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { api, jsonRequest } from "@/lib/api-client";

function getCriteria(text: string) {
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const [name, max] = line.split("|");
      return { name: name.trim(), maxScore: Number(max) };
    });
}

export default function RoundsPage() {
  const source = useApi<Round[]>("/api/admin/rounds");
  const mutation = useMutation(source.refresh);
  return (
    <>
      <h1>Rounds</h1>
      <section>
        <h2>Configure a round</h2>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const target = event.currentTarget;
            const form = new FormData(target);
            if (
              await mutation.run(() =>
                api(
                  "/api/admin/rounds",
                  jsonRequest("POST", {
                    name: form.get("name"),
                    order: Number(form.get("order")),
                    criteria: getCriteria(String(form.get("criteria"))),
                  }),
                ),
              )
            )
              target.reset();
          }}
        >
          <fieldset disabled={mutation.pending}>
            <label>
              Name
              <input name="name" required />
            </label>
            <label>
              Order
              <input name="order" type="number" min={1} required />
            </label>
            <label>
              Criteria, one per line (name | maximum score)
              <textarea
                name="criteria"
                rows={4}
                required
                placeholder="Criterion name | 10"
              />
            </label>
            <button>Create round</button>
          </fieldset>
        </form>
      </section>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data?.length === 0 && <p>No rounds configured.</p>}
        {source.data?.map((round) => (
          <section key={`${round.id}-${round.version}`}>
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
              disabled={mutation.pending}
              onClick={() => {
                if (
                  window.confirm(
                    round.isActive
                      ? "Deactivate this round?"
                      : "Switch the active round?",
                  )
                )
                  void mutation.run(() =>
                    api(
                      `/api/admin/rounds/${round.id}/${round.isActive ? "deactivate" : "activate"}`,
                      jsonRequest("POST"),
                    ),
                  );
              }}
            >
              {round.isActive ? "Deactivate" : "Activate"}
            </button>
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                await mutation.run(() =>
                  api(
                    `/api/admin/rounds/${round.id}`,
                    jsonRequest("PATCH", {
                      name: form.get("name"),
                      order: Number(form.get("order")),
                      ...(form.get("replaceCriteria")
                        ? {
                            criteria: getCriteria(String(form.get("criteria"))),
                          }
                        : {}),
                      version: round.version,
                    }),
                  ),
                );
              }}
            >
              <fieldset disabled={mutation.pending}>
                <legend>Edit round</legend>
                <label>
                  Name
                  <input name="name" defaultValue={round.name} required />
                </label>
                <label>
                  Order
                  <input
                    type="number"
                    min={1}
                    name="order"
                    defaultValue={round.order}
                    required
                  />
                </label>
                <label>
                  <input
                    name="replaceCriteria"
                    type="checkbox"
                    disabled={round.isActive}
                  />{" "}
                  Replace criteria (inactive and unscored rounds only)
                </label>
                <label>
                  Criteria
                  <textarea
                    name="criteria"
                    defaultValue={round.criteria
                      .map(
                        (criterion) =>
                          `${criterion.name} | ${criterion.maxScore}`,
                      )
                      .join("\n")}
                    rows={4}
                  />
                </label>
                <button>Save changes</button>
              </fieldset>
            </form>
            <button
              disabled={round.isActive || mutation.pending}
              onClick={() => {
                if (window.confirm("Remove this unscored round?"))
                  void mutation.run(() =>
                    api(`/api/admin/rounds/${round.id}`, jsonRequest("DELETE")),
                  );
              }}
            >
              Remove round
            </button>
          </section>
        ))}
      </FetchState>
      <Feedback {...mutation} />
    </>
  );
}
