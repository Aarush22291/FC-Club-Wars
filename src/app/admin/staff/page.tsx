import { requireDashboardPage } from "@/server/auth/pages";
import { StaffManagement } from "@/components/admin/staff";
export const metadata = { title: "Staff permissions" };
export default async function Page() {
  await requireDashboardPage("/admin");
  return <StaffManagement />;
}
