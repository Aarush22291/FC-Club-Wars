import { TeamRoster } from "@/components/team-roster";

export default function RosterPage() {
  return (
    <>
      <h1>Team roster</h1>
      <TeamRoster endpoint="/api/teams/me" />
    </>
  );
}
