import { requireDashboardPage } from "@/server/auth/pages";
import { JudgeDashboard } from "@/components/judge-dashboard";

export default async function JudgePage() {
  await requireDashboardPage("/judge");
  return (
    <>
      <h1>Judge dashboard</h1>
      <JudgeDashboard />
    </>
  );
}
