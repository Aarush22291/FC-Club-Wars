import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { SignOut } from "@/components/sign-out";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireDashboardPage("/admin");
  return (
    <>
      <nav>
        <Link href="/admin">Overview</Link>
        <Link href="/admin/teams">Teams</Link>
        <Link href="/admin/rounds">Rounds</Link>
        <Link href="/admin/attendance">Attendance</Link>
        <Link href="/admin/judges">Judges</Link>
        <Link href="/admin/leaderboard">Leaderboard</Link>
        <SignOut />
      </nav>
      {children}
    </>
  );
}
