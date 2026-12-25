import { getTeamDetail } from "@/server/services/teams";
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { requireDashboardPage } from "@/server/auth/pages";
import { TeamRoster } from "@/components/team-roster";

export const metadata = { title: "Team roster" };
export default async function RosterPage() {
  const actor = await requireDashboardPage("/team");
  const initial = await getTeamDetail(
    actor,
    requireApprovedRepresentative(actor),
  );
  return (
    <>
      <h1>Team roster</h1>
      <TeamRoster endpoint="/api/teams/me" initial={initial} />
    </>
  );
}
