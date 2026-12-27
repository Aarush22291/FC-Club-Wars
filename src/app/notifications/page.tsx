import Link from "next/link";
import { NotificationInbox } from "@/components/notification-inbox";
import { SignOut } from "@/components/sign-out";
import { pageActor } from "@/server/auth/pages";
import { dashboardPath } from "@/server/auth/policy";
import { listNotifications } from "@/server/services/notifications";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notifications" };

export default async function Page() {
  const actor = await pageActor();
  const rows = await listNotifications(actor, {
    limit: 50,
    offset: 0,
    take: 51,
  });
  return (
    <main id="main-content" tabIndex={-1}>
      <nav aria-label="Account navigation">
        <Link href={dashboardPath(actor)}>Dashboard</Link>
        {actor.role === "ADMIN" && (
          <Link href="/admin/notifications">Manage notifications</Link>
        )}
        <SignOut />
      </nav>
      <NotificationInbox
        initial={{
          data: rows.slice(0, 50),
          nextOffset: rows.length > 50 ? 50 : null,
        }}
      />
    </main>
  );
}
