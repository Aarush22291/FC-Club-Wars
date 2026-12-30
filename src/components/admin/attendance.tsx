"use client";

import { useConfirmation } from "@/components/confirmation";

import { useState, useRef } from "react";
import type { AttendanceTeam, Day, TeamSummary } from "@/contracts/models";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { clubWarsApi } from "@/lib/api";

export function AttendancePage({
  initial,
  delegated = false,
}: {
  delegated?: boolean;
  initial?: { teams: TeamSummary[]; attendance: AttendanceTeam[] };
}) {
  const confirm = useConfirmation();
  const dirty = useRef(new Set<string>());
  const choose = async (change: () => void) => {
    if (
      dirty.current.size &&
      !(await confirm("Discard unsaved attendance marks?"))
    )
      return;
    dirty.current.clear();
    change();
  };
  const [day, setDay] = useState<Day>(1);
  const [teamId, setTeamId] = useState("");
  const teams = useApi(
    delegated ? null : clubWarsApi.admin.teams.list(),
    undefined,
    initial ? { data: initial.teams } : undefined,
  );
  const delegatedTeams = useApi(
    delegated ? clubWarsApi.admin.attendance.list({ day }) : null,
  );
  const choices = delegated
    ? delegatedTeams.data?.map((row) => ({
        id: row.teamId,
        name: row.teamName,
      }))
    : teams.data;
  const filter = { day, teamId: teamId || undefined };
  const source = useApi(
    clubWarsApi.admin.attendance.list(filter),
    undefined,
    initial ? { data: initial.attendance } : undefined,
  );
  return (
    <>
      <h1>Attendance</h1>
      <div className="row">
        {([1, 2] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={day === value}
            onClick={() => choose(() => setDay(value))}
          >
            Day {value}
          </button>
        ))}
      </div>
      {delegatedTeams.error && (
        <FetchState {...delegatedTeams} onRetry={delegatedTeams.refresh}>
          <p>Club filter unavailable.</p>
        </FetchState>
      )}
      {teams.error && (
        <FetchState {...teams} onRetry={teams.refresh}>
          <p>Team filter unavailable.</p>
        </FetchState>
      )}
      <label htmlFor="attendance-club">Club</label>
      <select
        id="attendance-club"
        value={teamId}
        onChange={(event) => {
          const next = event.target.value;
          void choose(() => setTeamId(next));
        }}
      >
        <option value="">All clubs</option>
        {choices?.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
      <a href={clubWarsApi.admin.attendance.exportCsv(filter).url}>
        Export Day {day} CSV
      </a>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data?.length === 0 && <p>No rosters for this filter.</p>}
        {source.data?.map((team) => (
          <AttendanceForm
            key={`${team.teamId}-${team.day}`}
            team={team}
            reload={source.refresh}
            loading={source.loading}
            onDirty={(value) =>
              value
                ? dirty.current.add(team.teamId)
                : dirty.current.delete(team.teamId)
            }
          />
        ))}
      </FetchState>
    </>
  );
}

function AttendanceForm({
  team,
  reload,
  onDirty,
  loading,
}: {
  team: AttendanceTeam;
  reload: () => Promise<void>;
  onDirty: (value: boolean) => void;
  loading: boolean;
}) {
  const mutation = useMutation(reload);
  const [marks, setMarks] = useState<Record<string, "PRESENT" | "ABSENT">>({});
  return (
    <section>
      <h2>{team.teamName}</h2>
      {team.members.length === 0 ? (
        <p>No members on this day.</p>
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              await mutation.run(() =>
                clubWarsApi.admin.attendance.mark({
                  teamId: team.teamId,
                  day: team.day,
                  version: team.version,
                  marks: Object.entries(marks).map(([memberId, status]) => ({
                    memberId,
                    status,
                  })),
                }),
              )
            ) {
              setMarks({});
              onDirty(false);
            }
          }}
        >
          <fieldset disabled={mutation.pending || loading}>
            {team.members.map((member) => (
              <div key={member.id}>
                <label htmlFor={`mark-${team.teamId}-${member.id}`}>
                  {member.name}
                </label>
                <select
                  id={`mark-${team.teamId}-${member.id}`}
                  value={marks[member.id] ?? member.status}
                  onChange={(event) => {
                    const value = event.target.value as
                      "PRESENT" | "ABSENT" | "UNMARKED";
                    const next = { ...marks };
                    if (value === "UNMARKED" || value === member.status)
                      delete next[member.id];
                    else next[member.id] = value;
                    setMarks(next);
                    onDirty(Object.keys(next).length > 0);
                  }}
                >
                  {member.status === "UNMARKED" && (
                    <option value="UNMARKED">Unmarked</option>
                  )}
                  <option value="PRESENT">Present</option>
                  <option value="ABSENT">Absent</option>
                </select>
              </div>
            ))}
            <button
              disabled={
                !Object.keys(marks).length || mutation.pending || loading
              }
            >
              Save attendance
            </button>
          </fieldset>
        </form>
      )}
      <Feedback {...mutation} />
    </section>
  );
}
