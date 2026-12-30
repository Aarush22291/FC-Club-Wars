import { requireDashboardPage } from "@/server/auth/pages";
export default async function Page() {
  const actor = await requireDashboardPage("/staff");
  return (
    <>
      <h1>Staff dashboard</h1>
      {actor.permissions?.length ? (
        <p>Assigned permissions: {actor.permissions.join(", ")}</p>
      ) : (
        <p>
          No operational permissions are assigned. Contact an administrator.
        </p>
      )}
    </>
  );
}
