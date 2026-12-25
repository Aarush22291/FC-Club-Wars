import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { SignOut } from "@/components/sign-out";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function JudgeLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireDashboardPage("/judge");
  return (
    <>
      <nav>
        <Link href="/judge">Assigned teams</Link>
        <SignOut />
      </nav>
      {children}
    </>
  );
}
