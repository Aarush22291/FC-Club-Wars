import { requireDashboardPage } from "@/server/auth/pages";
import { TeamSummary } from "@/components/team-summary";

export default async function TeamDashboard() {
  await requireDashboardPage("/team");
  return (
    <>
      <h1>Team dashboard</h1>
      <TeamSummary />
    </>
  );
}
