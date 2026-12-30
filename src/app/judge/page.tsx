import { requireJudgingPage } from "@/server/auth/pages";
import { judgeDashboard } from "@/server/services/judge-dashboard";
import { JudgeDashboard } from "@/components/judge-dashboard";

export default async function JudgePage() {
  const actor = await requireJudgingPage();
  return (
    <>
      <h1>Judge dashboard</h1>
      <JudgeDashboard initial={await judgeDashboard(actor)} />
    </>
  );
}
