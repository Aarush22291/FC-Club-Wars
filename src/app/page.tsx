import Link from "next/link";

export default function Home() {
  return (
    <>
      <h1>Club Wars 2027</h1>
      <nav>
        <Link href="/login">Sign in</Link>
        <Link href="/register">Register your club</Link>
        <Link href="/leaderboard">Leaderboard</Link>
      </nav>
    </>
  );
}
