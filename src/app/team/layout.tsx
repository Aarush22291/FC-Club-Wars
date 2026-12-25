import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { SignOut } from "@/components/sign-out";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function TeamLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireDashboardPage("/team");
  return (
    <>
      <nav>
        <Link href="/team">Overview</Link>
        <Link href="/team/roster">Roster</Link>
        <Link href="/team/settings">Club settings</Link>
        <SignOut />
      </nav>
      {children}
    </>
  );
}
