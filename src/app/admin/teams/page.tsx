import { requireDashboardPage } from "@/server/auth/pages";
import { listTeams } from "@/server/services/teams";
import { listPayments } from "@/server/services/payments";
import { AdminTeams } from "@/components/admin/teams";
export const metadata = { title: "Teams and payments" };
export default async function Page() {
  const actor = await requireDashboardPage("/admin");
  const page = { limit: 50, offset: 0, take: 51 };
  const [teams, payments] = await Promise.all([
    listTeams(actor, undefined, page),
    listPayments(actor, "PENDING", page),
  ]);
  return (
    <AdminTeams
      initial={{
        teams: teams.slice(0, 50),
        payments: payments.slice(0, 50),
        teamNext: teams.length > 50 ? 50 : null,
        paymentNext: payments.length > 50 ? 50 : null,
      }}
    />
  );
}
