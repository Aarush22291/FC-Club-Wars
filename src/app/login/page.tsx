import { LoginForm } from "@/components/login-form";
export const metadata = { title: "Sign in" };
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const requested = (await searchParams).returnTo;
  const returnTo =
    typeof requested === "string" &&
    (/^\/(admin|team|judge|pending|dashboard)(?:\/[^?#\\]*)?$/.test(
      requested,
    ) ||
      requested === "/notifications")
      ? requested
      : "/dashboard";
  return (
    <main id="main-content" tabIndex={-1}>
      <LoginForm returnTo={returnTo} />
    </main>
  );
}
