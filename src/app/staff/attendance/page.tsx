import { requireDashboardPage } from "@/server/auth/pages";
import { hasPermission } from "@/server/auth/policy";
import { redirect } from "next/navigation";
import { AttendancePage } from "@/components/admin/attendance";
export default async function Page() {
  const actor = await requireDashboardPage("/staff");
  if (!hasPermission(actor, "ATTENDANCE")) redirect("/staff");
  return <AttendancePage delegated />;
}
