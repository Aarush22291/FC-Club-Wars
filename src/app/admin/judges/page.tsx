"use client";

import type { Judge, JudgeAssignment, TeamSummary } from "@/contracts/models";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { api, jsonRequest } from "@/lib/api-client";

export default function JudgesPage() {
  const judges = useApi<Judge[]>("/api/admin/judges");
  const teams = useApi<TeamSummary[]>(
    "/api/admin/teams?approvalStatus=APPROVED",
  );
  const assignments = useApi<JudgeAssignment[]>("/api/admin/judge-assignments");
  const mutation = useMutation(() => {
    judges.refresh();
    assignments.refresh();
  });
  return (
    <>
      <h1>Judges and team assignments</h1>
      <section>
        <h2>Judge access</h2>
        <FetchState {...judges} onRetry={judges.refresh}>
          {judges.data?.map((judge) => (
            <div key={judge.id}>
              <p>
                {judge.name} · {judge.email} ·{" "}
                {judge.isActive ? "Active" : "Revoked"}
              </p>
              <button
                disabled={!judge.isActive || mutation.pending}
                onClick={() => {
                  if (window.confirm("Revoke judge access?"))
                    void mutation.run(() =>
                      api(
                        `/api/admin/judges/${encodeURIComponent(judge.id)}`,
                        jsonRequest("DELETE"),
                      ),
                    );
                }}
              >
                Revoke access
              </button>
            </div>
          ))}
        </FetchState>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const target = event.currentTarget;
            const form = new FormData(target);
            if (
              await mutation.run(() =>
                api(
                  "/api/admin/judges",
                  jsonRequest("POST", { userId: form.get("userId") }),
                ),
              )
            )
              target.reset();
          }}
        >
          <label>
            Existing Neon Auth user ID
            <input name="userId" required />
          </label>
          <button disabled={mutation.pending}>Grant judge access</button>
        </form>
      </section>
      <section>
        <h2>Manual assignments</h2>
        <FetchState {...teams} onRetry={teams.refresh}>
          <FetchState {...assignments} onRetry={assignments.refresh}>
            {teams.data && judges.data && assignments.data && (
              <form
                key={JSON.stringify(assignments.data)}
                onSubmit={async (event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  const activeTeamIds = new Set(
                    teams.data!.map((team) => team.id),
                  );
                  const saved = assignments.data!.filter(
                    (assignment) => !activeTeamIds.has(assignment.teamId),
                  );
                  for (const team of teams.data!) {
                    const judgeId = String(form.get(team.id) ?? "");
                    if (judgeId) saved.push({ teamId: team.id, judgeId });
                  }
                  if (window.confirm("Apply the selected team assignments?"))
                    await mutation.run(() =>
                      api(
                        "/api/admin/judge-assignments",
                        jsonRequest("PUT", { assignments: saved }),
                      ),
                    );
                }}
              >
                {teams.data.map((team) => (
                  <label key={team.id}>
                    {team.name}
                    <select
                      name={team.id}
                      defaultValue={
                        assignments.data!.find(
                          (assignment) => assignment.teamId === team.id,
                        )?.judgeId ?? ""
                      }
                    >
                      <option value="">Unassigned</option>
                      {judges.data!.map((judge) => (
                        <option
                          key={judge.id}
                          value={judge.id}
                          disabled={!judge.isActive}
                        >
                          {judge.name} {!judge.isActive ? "(revoked)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <button disabled={mutation.pending}>Apply assignments</button>
              </form>
            )}
          </FetchState>
        </FetchState>
      </section>
      <Feedback {...mutation} />
    </>
  );
}
