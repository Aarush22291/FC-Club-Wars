import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { SignOut } from "@/components/sign-out";
import Link from "next/link";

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
      <p>
        <Link href="/notifications">Notification inbox</Link>
      </p>
      <SignOut />
    </main>
  );
}
