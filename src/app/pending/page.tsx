import { requireDashboardPage } from "@/server/auth/pages";

export default async function Pending() {
  const actor = await requireDashboardPage("/pending");
  return (
    <>
      <h1>Registration status</h1>
      <p>
        {actor.approvalStatus === "REJECTED"
          ? "Registration rejected"
          : "Awaiting verification"}
      </p>
    </>
  );
}
