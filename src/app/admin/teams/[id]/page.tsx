import { AdminTeam } from "@/components/admin-team";
export default async function AdminTeamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <AdminTeam teamId={(await params).id} />;
}
