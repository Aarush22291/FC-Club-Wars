import { redirect } from "next/navigation";
import { pageActor } from "@/server/auth/pages";
import { dashboardPath } from "@/server/auth/policy";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  redirect(dashboardPath(await pageActor()));
}

