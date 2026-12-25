import { LoginForm } from "@/components/login-form";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const requested = (await searchParams).returnTo;
  const returnTo =
    typeof requested === "string" &&
    /^\/(admin|team|judge|pending|dashboard)(?:\/[^?#\\]*)?$/.test(requested)
      ? requested
      : "/dashboard";
  return <LoginForm returnTo={returnTo} />;
}
