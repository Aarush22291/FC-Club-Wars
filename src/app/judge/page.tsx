import { requireDashboardPage } from "@/server/auth/pages";
import { judgeDashboard } from "@/server/services/judge-dashboard";
import { JudgeDashboard } from "@/components/judge-dashboard";

export default async function JudgePage() {
  const actor = await requireDashboardPage("/judge");
  return (
    <>
      <h1>Judge dashboard</h1>
      <JudgeDashboard initial={await judgeDashboard(actor)} />
    </>
  );
}
