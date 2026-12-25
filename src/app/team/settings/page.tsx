import { getTeamDetail } from "@/server/services/teams";
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { requireDashboardPage } from "@/server/auth/pages";
import { TeamSummary } from "@/components/team-summary";
export const metadata = { title: "Club settings" };
export default async function SettingsPage() {
  const actor = await requireDashboardPage("/team");
  const initial = await getTeamDetail(
    actor,
    requireApprovedRepresentative(actor),
  );
  return (
    <>
      <h1>Club settings</h1>
      <TeamSummary settings initial={initial} />
    </>
  );
}
