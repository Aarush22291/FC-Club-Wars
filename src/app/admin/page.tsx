import { requireDashboardPage } from "@/server/auth/pages";
import Link from "next/link";

export default async function AdminDashboard() {
  await requireDashboardPage("/admin");
  return (
    <>
      <h1>Admin dashboard</h1>
      <section>
        <h2>Event operations</h2>
        <ul>
          <li>
            <Link href="/admin/teams">
              Review teams and payment screenshots
            </Link>
          </li>
          <li>
            <Link href="/admin/rounds">Configure and activate rounds</Link>
          </li>
          <li>
            <Link href="/admin/attendance">Mark or export attendance</Link>
          </li>
          <li>
            <Link href="/admin/judges">
              Configure judge access and assignments
            </Link>
          </li>
          <li>
            <Link href="/admin/staff">Manage delegated staff permissions</Link>
          </li>
          <li>
            <Link href="/admin/leaderboard">Preview or publish rankings</Link>
          </li>
          <li>
            <Link href="/admin/notifications">
              Publish announcements and deadline notices
            </Link>
          </li>
          <li>
            <Link href="/admin/audit">
              Review administrative and scoring history
            </Link>
          </li>
        </ul>
      </section>
    </>
  );
}
