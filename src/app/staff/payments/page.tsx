import { requireDashboardPage } from "@/server/auth/pages";
import { hasPermission } from "@/server/auth/policy";
import { redirect } from "next/navigation";
import { StaffPayments } from "@/components/staff-payments";
export default async function Page() {
  const actor = await requireDashboardPage("/staff");
  if (!hasPermission(actor, "PAYMENTS")) redirect("/staff");
  return <StaffPayments />;
}
