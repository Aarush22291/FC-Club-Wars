import { AdminNotifications } from "@/components/admin/notifications";
import { requireDashboardPage } from "@/server/auth/pages";
import { listAdminNotifications } from "@/server/services/notifications";

export const metadata = { title: "Manage notifications" };

export default async function Page() {
  const actor = await requireDashboardPage("/admin");
  const rows = await listAdminNotifications(actor, {
    limit: 50,
    offset: 0,
    take: 51,
  });
  return (
    <AdminNotifications
      initial={{
        data: rows.slice(0, 50),
        nextOffset: rows.length > 50 ? 50 : null,
      }}
    />
  );
}
