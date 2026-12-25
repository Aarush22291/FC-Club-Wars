import { ScoreEditor } from "@/components/score-editor";
export default async function JudgeTeamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <ScoreEditor teamId={(await params).id} />;
}
