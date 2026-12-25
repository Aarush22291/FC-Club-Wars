import { requireDashboardPage } from "@/server/auth/pages";
import { listTeams } from "@/server/services/teams";
import { listAttendance } from "@/server/services/attendance";
import { AttendancePage } from "@/components/admin/attendance";
export default async function Page() {
  const actor = await requireDashboardPage("/admin");
  const [teams, attendance] = await Promise.all([
    listTeams(actor),
    listAttendance(actor, 1),
  ]);
  return <AttendancePage initial={{ teams, attendance }} />;
}
export const metadata = { title: "Attendance" };
