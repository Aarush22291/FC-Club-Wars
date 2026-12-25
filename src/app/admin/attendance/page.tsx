"use client";

import { useState } from "react";
import type { AttendanceTeam, Day, TeamSummary } from "@/contracts/models";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { api, jsonRequest } from "@/lib/api-client";

export default function AttendancePage() {
  const [day, setDay] = useState<Day>(1);
  const [teamId, setTeamId] = useState("");
  const teams = useApi<TeamSummary[]>("/api/admin/teams");
  const query = `day=${day}${teamId ? `&teamId=${teamId}` : ""}`;
  const source = useApi<AttendanceTeam[]>(`/api/admin/attendance?${query}`);
  return (
    <>
      <h1>Attendance</h1>
      <div className="row">
        {([1, 2] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={day === value}
            onClick={() => setDay(value)}
          >
            Day {value}
          </button>
        ))}
      </div>
      <label htmlFor="attendance-club">Club</label>
      <select
        id="attendance-club"
        value={teamId}
        onChange={(event) => setTeamId(event.target.value)}
      >
        <option value="">All clubs</option>
        {teams.data?.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
      <a href={`/api/admin/attendance/export?${query}`}>Export Day {day} CSV</a>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data?.length === 0 && <p>No rosters for this filter.</p>}
        {source.data?.map((team) => (
          <AttendanceForm
            key={`${team.teamId}-${team.day}-${team.version}`}
            team={team}
            reload={source.refresh}
          />
        ))}
      </FetchState>
    </>
  );
}

function AttendanceForm({
  team,
  reload,
}: {
  team: AttendanceTeam;
  reload: () => void;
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
            await mutation.run(() =>
              api(
                "/api/admin/attendance",
                jsonRequest("PUT", {
                  teamId: team.teamId,
                  day: team.day,
                  version: team.version,
                  marks: Object.entries(marks).map(([memberId, status]) => ({
                    memberId,
                    status,
                  })),
                }),
              ),
            );
          }}
        >
          <fieldset disabled={mutation.pending}>
            {team.members.map((member) => (
              <div key={member.id}>
                <label htmlFor={`mark-${team.teamId}-${member.id}`}>
                  {member.name}
                </label>
                <select
                  id={`mark-${team.teamId}-${member.id}`}
                  value={marks[member.id] ?? member.status}
                  onChange={(event) =>
                    setMarks((current) => {
                      const value = event.target.value as
                        "PRESENT" | "ABSENT" | "UNMARKED";
                      const next = { ...current };
                      if (value === "UNMARKED" || value === member.status)
                        delete next[member.id];
                      else next[member.id] = value;
                      return next;
                    })
                  }
                >
                  {member.status === "UNMARKED" && (
                    <option value="UNMARKED">Unmarked</option>
                  )}
                  <option value="PRESENT">Present</option>
                  <option value="ABSENT">Absent</option>
                </select>
              </div>
            ))}
            <button disabled={!Object.keys(marks).length || mutation.pending}>
              Save attendance
            </button>
          </fieldset>
        </form>
      )}
      <Feedback {...mutation} />
    </section>
  );
}
