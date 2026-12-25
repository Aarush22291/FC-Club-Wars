"use client";

import { useRouter } from "next/navigation";
import type { TeamDetail } from "@/contracts/models";
import { api, jsonRequest } from "@/lib/api-client";
import { Feedback, FetchState, useApi, useMutation } from "./api-state";
import { TeamRosterEditor } from "./team-roster";

export function AdminTeam({ teamId }: { teamId: string }) {
  const endpoint = `/api/admin/teams/${teamId}`;
  const source = useApi<TeamDetail>(endpoint);
  const mutation = useMutation(source.refresh);
  const router = useRouter();
  return (
    <>
      <h1>Team administration</h1>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data && (
          <section>
            <h2>{source.data.name}</h2>
            <p>
              Registration: {source.data.approvalStatus} · Payment:{" "}
              {source.data.paymentStatus}
            </p>
            <form
              key={source.data.version}
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                await mutation.run(() =>
                  api(
                    endpoint,
                    jsonRequest("PATCH", {
                      name: form.get("name"),
                      version: source.data!.version,
                    }),
                  ),
                );
              }}
            >
              <label>
                Club name
                <input name="name" defaultValue={source.data.name} required />
              </label>
              <button disabled={mutation.pending || source.loading}>
                Save club name
              </button>
            </form>
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                if (window.confirm("Change registration approval?"))
                  await mutation.run(() =>
                    api(
                      `${endpoint}/approval`,
                      jsonRequest("PATCH", {
                        status: form.get("status"),
                        reason: form.get("reason"),
                        version: source.data!.version,
                      }),
                    ),
                  );
              }}
            >
              <label>
                Approval
                <select name="status">
                  <option>APPROVED</option>
                  <option>REJECTED</option>
                </select>
              </label>
              <label>
                Reason
                <input name="reason" maxLength={500} />
              </label>
              <button disabled={mutation.pending || source.loading}>
                Save approval
              </button>
            </form>
            <button
              disabled={mutation.pending || source.loading}
              onClick={async () => {
                if (
                  window.confirm(
                    "Archive this team and remove its dashboard access?",
                  )
                )
                  if (
                    await mutation.run(() =>
                      api(endpoint, jsonRequest("DELETE")),
                    )
                  )
                    router.replace("/admin/teams");
              }}
            >
              Archive team
            </button>
            <Feedback {...mutation} />
          </section>
        )}
        {source.data && (
          <TeamRosterEditor
            endpoint={endpoint}
            team={source.data}
            loading={source.loading || mutation.pending}
            refresh={source.refresh}
            admin
          />
        )}
      </FetchState>
    </>
  );
}
