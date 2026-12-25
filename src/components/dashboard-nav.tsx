"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SignOut } from "./sign-out";

export function DashboardNav({
  label,
  links,
}: {
  label: string;
  links: { href: string; title: string }[];
}) {
  const pathname = usePathname();
  return (
    <nav className="dashboard-nav" aria-label={label}>
      {links.map(({ href, title }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
        >
          {title}
        </Link>
      ))}
      <SignOut />
    </nav>
  );
}
