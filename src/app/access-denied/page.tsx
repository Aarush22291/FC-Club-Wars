import { SignOut } from "@/components/sign-out";
import Link from "next/link";
import { getIdentity } from "@/server/auth/session";
import { getDb } from "@/db";
import { appUsers } from "@/db/schema";
import { eq } from "drizzle-orm";

export default async function AccessDenied() {
  const identity = await getIdentity(true);
  const [account] = identity
    ? await getDb()
        .select({ id: appUsers.id })
        .from(appUsers)
        .where(eq(appUsers.id, identity.id))
    : [];
  return (
    <>
      <h1>Access unavailable</h1>
      <p>
        Your Club Wars access is unavailable. Contact an organizer if your
        application or staff access needs review.
      </p>
      {identity && !account && (
        <p>
          <Link href="/register">Complete club registration</Link>
        </p>
      )}
      {identity ? <SignOut /> : <Link href="/login">Sign in</Link>}
    </>
  );
}
