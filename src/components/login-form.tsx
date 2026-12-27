"use client";

import { useState, useRef, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { clubWarsApi } from "@/lib/api";

export function LoginForm({ returnTo }: { returnTo: string }) {
  const busy = useRef(false);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const result = await clubWarsApi.auth.signIn({
        email: String(form.get("email")).trim(),
        password: String(form.get("password")),
      });
      if (result.error) throw new Error("Sign-in failed");
      router.replace(returnTo);
      router.refresh();
    } catch {
      setError("Unable to sign in. Check your credentials and try again.");
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <h1>Sign in</h1>
      <form onSubmit={signIn}>
        <p>
          <label htmlFor="email">Email</label>
          <br />
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </p>
        <p>
          <label htmlFor="password">Password</label>
          <br />
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </p>
        {error && (
          <p role="alert" className="notice error">
            {error}
          </p>
        )}
        <button type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p>
        <Link href="/forgot-password">Forgot password?</Link>
      </p>
      <p>
        <Link href="/register">Register your club</Link>
      </p>
    </>
  );
}
