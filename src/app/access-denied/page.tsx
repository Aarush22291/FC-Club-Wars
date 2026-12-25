import { SignOut } from "@/components/sign-out";
import Link from "next/link";

export default function AccessDenied() {
  return (
    <>
      <h1>Access unavailable</h1>
      <p>Your Club Wars account is not ready for access.</p>
      <p>
        <Link href="/register">Complete club registration</Link>
      </p>
      <SignOut />
    </>
  );
}
