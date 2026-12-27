import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { DashboardNav } from "@/components/dashboard-nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Team dashboard" };

export default async function TeamLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireDashboardPage("/team");
  return (
    <>
      <DashboardNav
        label="Team dashboard"
        links={[
          { href: "/team", title: "Overview" },
          { href: "/team/roster", title: "Roster" },
          { href: "/team/settings", title: "Club settings" },
          { href: "/notifications", title: "Inbox" },
        ]}
      />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
