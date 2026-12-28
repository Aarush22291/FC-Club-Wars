import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { DashboardNav } from "@/components/dashboard-nav";
import { hasPermission } from "@/server/auth/policy";
export const dynamic = "force-dynamic";
export default async function StaffLayout({
  children,
}: {
  children: ReactNode;
}) {
  const actor = await requireDashboardPage("/staff");
  return (
    <>
      <DashboardNav
        label="Staff dashboard"
        links={[
          { href: "/staff", title: "Overview" },
          ...(hasPermission(actor, "PAYMENTS")
            ? [{ href: "/staff/payments", title: "Payments" }]
            : []),
          ...(hasPermission(actor, "ATTENDANCE")
            ? [{ href: "/staff/attendance", title: "Attendance" }]
            : []),
          ...(hasPermission(actor, "JUDGING")
            ? [{ href: "/judge", title: "Judging" }]
            : []),
          { href: "/notifications", title: "Inbox" },
        ]}
      />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
