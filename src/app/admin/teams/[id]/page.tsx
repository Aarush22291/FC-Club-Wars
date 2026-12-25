import { AdminTeam } from "@/components/admin-team";
import { requireDashboardPage } from "@/server/auth/pages";
import { getTeamDetail } from "@/server/services/teams";
import { idSchema } from "@/contracts/validation";
import { ApiError } from "@/server/http/errors";
import { notFound } from "next/navigation";
export const metadata = { title: "Team administration" };
export default async function AdminTeamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireDashboardPage("/admin");
  const result = idSchema.safeParse((await params).id);
  if (!result.success) notFound();
  const initial = await getTeamDetail(actor, result.data).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <AdminTeam teamId={result.data} initial={initial} />;
}
