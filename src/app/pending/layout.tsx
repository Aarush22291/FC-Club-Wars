import type { ReactNode } from "react";
import { requireDashboardPage } from "@/server/auth/pages";
import { SignOut } from "@/components/sign-out";

export const dynamic = "force-dynamic";

export default async function PendingLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireDashboardPage("/pending");
  return (
    <>
      {children}
      <SignOut />
    </>
  );
}
