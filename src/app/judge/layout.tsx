import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { DashboardNav } from "@/components/dashboard-nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Judge dashboard" };

export default async function JudgeLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireDashboardPage("/judge");
  return (
    <>
      <DashboardNav
        label="Judge dashboard"
        links={[
          { href: "/judge", title: "Assigned teams" },
          { href: "/notifications", title: "Inbox" },
        ]}
      />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
    </>
  );
}
