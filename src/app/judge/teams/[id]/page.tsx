import { requireDashboardPage } from "@/server/auth/pages";
import { judgeDashboard } from "@/server/services/judge-dashboard";
import { ScoreEditor } from "@/components/score-editor";
export default async function JudgeTeamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireDashboardPage("/judge");
  return (
    <ScoreEditor
      teamId={(await params).id}
      initial={await judgeDashboard(actor)}
    />
  );
}
