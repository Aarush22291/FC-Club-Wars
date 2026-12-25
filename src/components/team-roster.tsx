"use client";

import { useState } from "react";
import type { Day, Member, TeamDetail } from "@/contracts/models";
import { api, jsonRequest } from "@/lib/api-client";
import { Feedback, FetchState, useApi, useMutation } from "./api-state";

export function TeamRoster({ endpoint }: { endpoint: string }) {
  const source = useApi<TeamDetail>(endpoint);
  return (
    <FetchState {...source} onRetry={source.refresh}>
      {source.data && (
        <TeamRosterEditor
          endpoint={endpoint}
          team={source.data}
          loading={source.loading}
          refresh={source.refresh}
        />
      )}
    </FetchState>
  );
}

export function TeamRosterEditor({
  endpoint,
  team,
  loading,
  refresh,
  admin = false,
}: {
  endpoint: string;
  team: TeamDetail;
  loading: boolean;
  refresh: () => void;
  admin?: boolean;
}) {
  const mutation = useMutation(refresh);
  const [day, setDay] = useState<Day>(1);
  const roster = team.rosters.find((row) => row.day === day);
  const disabled = mutation.pending || loading;
  const dayEditDisabled =
    disabled || (!admin && Boolean(roster?.attendanceLocked));
  const memberInput = (form: FormData, name: string) =>
    form.get("existingMemberId")
      ? { existingMemberId: form.get("existingMemberId") }
      : { name: form.get(name) };

  return (
    <>
      {roster && (
        <>
          <section>
            <h2>Constant members</h2>
            {!admin &&
            (team.constantsLocked ||
              team.rosters.some((row) => row.attendanceLocked)) ? (
              <>
                <p>Shared across both days. Locked.</p>
                <ul>
                  {roster.constant.map((member) => (
                    <li key={member.id}>{member.name}</li>
                  ))}
                </ul>
              </>
            ) : (
              <form
                key={team.version}
                onSubmit={async (event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  if (
                    admin ||
                    window.confirm("Save and lock these four constant members?")
                  )
                    await mutation.run(() =>
                      api(
                        `${endpoint}/roster/constant`,
                        jsonRequest("PUT", {
                          version: team.version,
                          members: Array.from({ length: 4 }, (_, i) => ({
                            name: form.get(`constant-${i}`),
                          })),
                        }),
                      ),
                    );
                }}
              >
                <fieldset disabled={disabled}>
                  {Array.from({ length: 4 }, (_, i) => (
                    <label key={i}>
                      Constant {i + 1}
                      <input
                        name={`constant-${i}`}
                        defaultValue={roster.constant[i]?.name}
                        required
                        maxLength={120}
                      />
                    </label>
                  ))}
                  <button>Save constants</button>
                </fieldset>
              </form>
            )}
          </section>
          <section>
            <h2>Day roster</h2>
            <div className="row" aria-label="Choose event day">
              {([1, 2] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setDay(value)}
                  aria-pressed={day === value}
                >
                  Day {value}
                </button>
              ))}
            </div>
            <p>
              {roster.count}/8 members · {4 - roster.variable.length} variable
              slots remaining
            </p>
            {roster.attendanceLocked && (
              <p>
                Attendance has begun for this day.{" "}
                {admin
                  ? "Changes preserve the captured attendance roster."
                  : "Ask an administrator for corrections."}
              </p>
            )}
            <ul>
              {roster.constant.map((member) => (
                <li key={member.id}>{member.name} (constant)</li>
              ))}
            </ul>
            {roster.variable.length === 0 && (
              <p>No variable members for this day.</p>
            )}
            {roster.variable.map((member) => (
              <VariableRow
                key={`${day}-${member.id}`}
                member={member}
                disabled={dayEditDisabled}
                replace={async (name) => {
                  await mutation.run(() =>
                    api(
                      `${endpoint}/roster/variable/${member.id}?day=${day}`,
                      jsonRequest("PATCH", {
                        replacement: { name },
                        version: team.version,
                      }),
                    ),
                  );
                }}
                remove={async () => {
                  if (window.confirm(`Remove ${member.name} from Day ${day}?`))
                    await mutation.run(() =>
                      api(
                        `${endpoint}/roster/variable/${member.id}?day=${day}&version=${team.version}`,
                        jsonRequest("DELETE"),
                      ),
                    );
                }}
              />
            ))}
            <form
              key={`add-${day}-${team.version}`}
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                await mutation.run(() =>
                  api(
                    `${endpoint}/roster/variable`,
                    jsonRequest("POST", {
                      day,
                      member: memberInput(form, "name"),
                      version: team.version,
                    }),
                  ),
                );
              }}
            >
              <fieldset
                disabled={dayEditDisabled || roster.variable.length >= 4}
              >
                <legend>Add variable member</legend>
                <label>
                  Name <input name="name" maxLength={120} />
                </label>
                <label>
                  Or reuse a member from the other day{" "}
                  <select name="existingMemberId">
                    <option value="">New member</option>
                    {team.rosters
                      .find((row) => row.day !== day)
                      ?.variable.filter(
                        (item) =>
                          !roster.variable.some(
                            (current) => current.id === item.id,
                          ),
                      )
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                  </select>
                </label>
                <button>Add member</button>
              </fieldset>
            </form>
          </section>
          {admin && (
            <section>
              <h2>Edit member details</h2>
              {[
                ...new Map(
                  team.rosters
                    .flatMap((row) => [...row.constant, ...row.variable])
                    .map((member) => [member.id, member]),
                ).values(),
              ].map((member) => (
                <form
                  className="row"
                  key={`${member.id}-${member.version}`}
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    await mutation.run(() =>
                      api(
                        `${endpoint}/members/${member.id}`,
                        jsonRequest("PATCH", {
                          name: form.get("name"),
                          version: member.version,
                        }),
                      ),
                    );
                  }}
                >
                  <label>
                    {member.name}
                    <input
                      name="name"
                      defaultValue={member.name}
                      required
                      maxLength={120}
                    />
                  </label>
                  <button disabled={disabled}>Save name</button>
                </form>
              ))}
            </section>
          )}
          <Feedback {...mutation} />
          <button onClick={refresh} disabled={loading}>
            Reload roster
          </button>
        </>
      )}
    </>
  );
}

function VariableRow({
  member,
  disabled,
  replace,
  remove,
}: {
  member: Member;
  disabled: boolean;
  replace: (name: string) => Promise<void>;
  remove: () => Promise<void>;
}) {
  return (
    <div>
      <p>{member.name}</p>
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          void replace(String(new FormData(event.currentTarget).get("name")));
        }}
      >
        <label>
          Replacement for {member.name}
          <input name="name" required maxLength={120} />
        </label>
        <button disabled={disabled}>Replace</button>
        <button type="button" disabled={disabled} onClick={remove}>
          Remove
        </button>
      </form>
    </div>
  );
}
