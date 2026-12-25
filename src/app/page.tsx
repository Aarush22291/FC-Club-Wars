import Link from "next/link";
import { cookies } from "next/headers";
import { NEON_AUTH_SESSION_COOKIE_NAME } from "@neon/auth/server";

export default async function Home() {
  // This link is only navigation; /dashboard validates the session and access.
  const hasSession = (await cookies()).has(NEON_AUTH_SESSION_COOKIE_NAME);
  return (
    <main id="main-content" tabIndex={-1}>
      <h1>Club Wars 2027</h1>
      <nav aria-label="Main navigation">
        {hasSession ? (
          <Link href="/dashboard">Open dashboard</Link>
        ) : (
          <Link href="/login">Sign in</Link>
        )}
        <Link href="/register">Register your club</Link>
        <Link href="/leaderboard">Leaderboard</Link>
      </nav>
    </main>
  );
}
