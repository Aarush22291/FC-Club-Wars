"use client";

import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { ClientApiError, clubWarsApi } from "@/lib/api";
import { ErrorNotice, useMutation } from "./api-state";

const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function ForgotPasswordForm() {
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    clientSnapshot,
    serverSnapshot,
  );
  const mutation = useMutation();
  return (
    <>
      <h1>Forgot your password?</h1>
      {mutation.saved ? (
        <p role="status" className="notice">
          If this email belongs to an account, you may receive a password reset
          link. Check your inbox and spam folder.
        </p>
      ) : (
        <form
          method="post"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            await mutation.run(() =>
              clubWarsApi.recovery.requestPasswordReset({
                email: String(form.get("email") ?? ""),
              }),
            );
          }}
        >
          <label>
            Email{" "}
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              disabled={!hydrated}
              maxLength={254}
            />
          </label>
          <button disabled={!hydrated || mutation.pending} type="submit">
            {mutation.pending ? "Requesting link…" : "Request reset link"}
          </button>
        </form>
      )}
      <ErrorNotice error={mutation.error} />
      <p>
        <Link href="/login">Back to sign in</Link>
      </p>
    </>
  );
}

export function ResetPasswordForm() {
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    clientSnapshot,
    serverSnapshot,
  );
  const mutation = useMutation();
  const token = useRef<string | null>(null);
  const captured = useRef(false);

  useEffect(() => {
    if (captured.current) return;
    captured.current = true;
    // Capture the provider link in memory and immediately remove the query
    // from browser history. It is never serialized into server component props.
    const url = new URL(window.location.href);
    if (
      url.searchParams.getAll("token").length === 1 &&
      !url.searchParams.has("error")
    )
      token.current = url.searchParams.get("token");
    if (url.search) window.history.replaceState(null, "", url.pathname);
  }, []);

  return (
    <>
      <h1>Reset your password</h1>
      {mutation.saved ? (
        <p role="status" className="notice">
          Password updated. Sign in with your new password.
        </p>
      ) : (
        <form
          method="post"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            const password = String(data.get("password") ?? "");
            const confirmation = String(data.get("confirmPassword") ?? "");
            const reset = await mutation.run(async () => {
              if (!token.current)
                throw new ClientApiError(
                  422,
                  "VALIDATION_ERROR",
                  "This reset link is missing or invalid. Request another link.",
                );
              if (password !== confirmation)
                throw new ClientApiError(
                  422,
                  "VALIDATION_ERROR",
                  "Passwords must match.",
                );
              await clubWarsApi.recovery.resetPassword({
                token: token.current,
                newPassword: password,
              });
            });
            if (reset) {
              token.current = null;
              form.reset();
            }
          }}
        >
          <label>
            New password{" "}
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
              disabled={!hydrated}
            />
          </label>
          <label>
            Confirm password{" "}
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
              disabled={!hydrated}
            />
          </label>
          <button disabled={!hydrated || mutation.pending} type="submit">
            {mutation.pending ? "Resetting password…" : "Reset password"}
          </button>
        </form>
      )}
      <ErrorNotice error={mutation.error} />
      <p>
        <Link href="/login">Sign in</Link>
      </p>
      {!mutation.saved && (
        <p>
          <Link href="/forgot-password">Request a new reset link</Link>
        </p>
      )}
    </>
  );
}
