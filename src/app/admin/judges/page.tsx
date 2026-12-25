import { requireDashboardPage } from "@/server/auth/pages";
import {
  listJudges,
  listAssignments,
  assignmentsEtag,
} from "@/server/services/judges";
import { listTeams } from "@/server/services/teams";
import { JudgesPage } from "@/components/admin/judges";
export const metadata = { title: "Judges and assignments" };
export default async function Page() {
  const actor = await requireDashboardPage("/admin");
  const [judges, teams, assignments] = await Promise.all([
    listJudges(actor),
    listTeams(actor, "APPROVED"),
    listAssignments(actor),
  ]);
  return (
    <JudgesPage
      initial={{
        judges,
        teams,
        assignments,
        etag: assignmentsEtag(assignments),
      }}
    />
  );
}
