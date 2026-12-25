import { getTeamDetail } from "@/server/services/teams";
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { requireDashboardPage } from "@/server/auth/pages";
import { TeamSummary } from "@/components/team-summary";

export default async function TeamDashboard() {
  const actor = await requireDashboardPage("/team");
  const initial = await getTeamDetail(
    actor,
    requireApprovedRepresentative(actor),
  );
  return (
    <>
      <h1>Team dashboard</h1>
      <TeamSummary initial={initial} />
    </>
  );
}
