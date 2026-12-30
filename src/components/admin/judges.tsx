"use client";

import { useConfirmation } from "@/components/confirmation";

import type { Judge, JudgeAssignment, TeamSummary } from "@/contracts/models";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { clubWarsApi } from "@/lib/api";

export function JudgesPage({
  initial,
}: {
  initial?: {
    judges: Judge[];
    teams: TeamSummary[];
    assignments: JudgeAssignment[];
    etag: string;
  };
}) {
  const confirm = useConfirmation();
  const judges = useApi(
    clubWarsApi.admin.judges.list(),
    undefined,
    initial ? { data: initial.judges } : undefined,
  );
  const teams = useApi(
    clubWarsApi.admin.teams.list({ approvalStatus: "APPROVED" }),
    undefined,
    initial ? { data: initial.teams } : undefined,
  );
  const assignments = useApi(
    clubWarsApi.admin.assignments.list(),
    undefined,
    initial ? { data: initial.assignments, etag: initial.etag } : undefined,
  );
  const provision = useMutation(() =>
    Promise.all([judges.refresh(), assignments.refresh()]),
  );
  const mapping = useMutation(assignments.refresh);
  return (
    <>
      <h1>Judges and team assignments</h1>
      <section>
        <h2>Judge access</h2>
        <FetchState {...judges} onRetry={judges.refresh}>
          {judges.data?.length === 0 && <p>No judges provisioned.</p>}
          {judges.data?.map((judge) => (
            <JudgeRow key={judge.id} judge={judge} refresh={judges.refresh} />
          ))}
        </FetchState>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const target = event.currentTarget;
            const form = new FormData(target);
            if (
              await provision.run(() =>
                clubWarsApi.admin.judges.provision({
                  userId: String(form.get("userId") ?? ""),
                }),
              )
            )
              target.reset();
          }}
        >
          <label>
            Existing Neon Auth user ID
            <input name="userId" required maxLength={200} />
          </label>
          <button disabled={provision.pending || judges.loading}>
            Grant judge access
          </button>
        </form>
        <Feedback {...provision} />
      </section>
      <section>
        <h2>Manual assignments</h2>
        {judges.error && (
          <FetchState {...judges} onRetry={judges.refresh}>
            <p>Judge data unavailable.</p>
          </FetchState>
        )}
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
                  if (await confirm("Apply the selected team assignments?"))
                    await mapping.run(() =>
                      clubWarsApi.admin.assignments.replace(
                        { assignments: saved },
                        assignments.etag ?? "",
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
                          disabled={
                            !judge.isActive &&
                            assignments.data!.find(
                              (assignment) => assignment.teamId === team.id,
                            )?.judgeId !== judge.id
                          }
                        >
                          {judge.name} {!judge.isActive ? "(revoked)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <button
                  disabled={
                    mapping.pending ||
                    assignments.loading ||
                    judges.loading ||
                    teams.loading ||
                    !assignments.etag
                  }
                >
                  Apply assignments
                </button>
              </form>
            )}
          </FetchState>
        </FetchState>
      </section>
      <Feedback {...mapping} />
    </>
  );
}

function JudgeRow({
  judge,
  refresh,
}: {
  judge: Judge;
  refresh: () => Promise<void>;
}) {
  const confirm = useConfirmation();
  const mutation = useMutation(refresh);
  return (
    <div>
      <p>
        {judge.name} · {judge.email} · {judge.isActive ? "Active" : "Revoked"}
        {judge.isStaff && " · Managed through Staff permissions"}
      </p>
      <button
        type="button"
        disabled={judge.isStaff || !judge.isActive || mutation.pending}
        onClick={async () => {
          if (await confirm("Revoke judge access?"))
            void mutation.run(() => clubWarsApi.admin.judges.revoke(judge.id));
        }}
      >
        Revoke access
      </button>
      <Feedback {...mutation} />
    </div>
  );
}
