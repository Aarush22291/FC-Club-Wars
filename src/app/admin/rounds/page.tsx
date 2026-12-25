import { requireDashboardPage } from "@/server/auth/pages";
import { listRounds } from "@/server/services/rounds";
import { RoundsPage } from "@/components/admin/rounds";
export default async function Page() {
  const actor = await requireDashboardPage("/admin");
  return <RoundsPage initial={await listRounds(actor)} />;
}
