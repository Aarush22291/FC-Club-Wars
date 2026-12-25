import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { SignOut } from "@/components/sign-out";

export const dynamic = "force-dynamic";
export const metadata = { title: "Registration status" };

export default async function PendingLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireDashboardPage("/pending");
  return (
    <main id="main-content" tabIndex={-1}>
      {children}
      <SignOut />
    </main>
  );
}
