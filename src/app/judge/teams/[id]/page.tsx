import { requireDashboardPage } from "@/server/auth/pages";
import { judgeDashboard } from "@/server/services/judge-dashboard";
import { ScoreEditor } from "@/components/score-editor";
import { idSchema } from "@/contracts/validation";
import { notFound } from "next/navigation";
export const metadata = { title: "Judge scoring" };
export default async function JudgeTeamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireDashboardPage("/judge");
  const result = idSchema.safeParse((await params).id);
  if (!result.success) notFound();
  return (
    <ScoreEditor teamId={result.data} initial={await judgeDashboard(actor)} />
  );
}
