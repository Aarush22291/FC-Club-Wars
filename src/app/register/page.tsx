"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, Feedback } from "@/components/api-state";
import { api, jsonRequest } from "@/lib/api-client";

export default function Register() {
  const router = useRouter();
  const mutation = useMutation();
  return (
    <>
      <h1>Club registration</h1>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          if (
            await mutation.run(() =>
              api(
                "/api/registration",
                jsonRequest("POST", {
                  clubName: form.get("clubName"),
                  repName: form.get("repName"),
                  email: form.get("email"),
                  ...(form.get("password")
                    ? { password: form.get("password") }
                    : {}),
                }),
              ),
            )
          ) {
            router.replace("/dashboard");
            router.refresh();
          }
        }}
      >
        <label>
          Club name <input name="clubName" required maxLength={120} />
        </label>
        <label>
          Representative name <input name="repName" required maxLength={120} />
        </label>
        <label>
          Email <input name="email" type="email" required maxLength={254} />
        </label>
        <label>
          Password (if creating an account){" "}
          <input
            name="password"
            type="password"
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
          />
        </label>
        <button disabled={mutation.pending}>Register</button>
        <Feedback {...mutation} />
      </form>
      <Link href="/login">
        Already have an account? Sign in to complete registration.
      </Link>
    </>
  );
}
