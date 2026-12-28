import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { DashboardNav } from "@/components/dashboard-nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Administration" };

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireDashboardPage("/admin");
  return (
    <>
      <DashboardNav
        label="Administration"
        links={[
          { href: "/admin", title: "Overview" },
          { href: "/admin/teams", title: "Teams" },
          { href: "/admin/rounds", title: "Rounds" },
          { href: "/admin/attendance", title: "Attendance" },
          { href: "/admin/judges", title: "Judges" },
          { href: "/admin/staff", title: "Staff" },
          { href: "/admin/leaderboard", title: "Leaderboard" },
          { href: "/admin/notifications", title: "Announcements" },
          { href: "/admin/audit", title: "Audit log" },
          { href: "/notifications", title: "Inbox" },
        ]}
      />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
