import "server-only";
import { createHash } from "node:crypto";
import type {
  PasswordRecoveryRequestInput,
  PasswordRecoveryResetInput,
} from "@/contracts/recovery";
import { getAuth } from "@/server/auth/neon";
import { getAppOrigin } from "@/server/env";
import { trustedClientIp } from "@/server/http/client-ip";
import { diagnostic, providerDiagnostic } from "@/server/http/diagnostics";
import { ApiError } from "@/server/http/errors";
import { limitBucket, maybePruneRateLimits } from "./rate-limit";

const unavailable = "Password recovery is temporarily unavailable.";
const limited = "Too many password recovery attempts. Try again later.";
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

async function limitRecovery(
  request: Request,
  operation: "request" | "reset",
  subject: string,
) {
  const ip = trustedClientIp(request, unavailable);
  await maybePruneRateLimits();
  if (ip)
    await limitBucket(`recovery:${operation}:ip:${hash(ip)}`, 30, limited);
  await limitBucket(
    `recovery:${operation}:subject:${hash(subject)}`,
    operation === "request" ? 5 : 10,
    limited,
  );
}

export async function requestPasswordRecovery(
  input: PasswordRecoveryRequestInput,
  request: Request,
) {
  await limitRecovery(request, "request", input.email);
  const redirectTo = `${getAppOrigin()}/reset-password`;
  // The provider performs the email lookup and delivery. Keep the exact same
  // public reply for a missing account, accepted request, or provider failure.
  // An email-dependent delivery failure must not create an enumeration oracle.
  try {
    const { error } = await getAuth().requestPasswordReset({
      email: input.email,
      redirectTo,
    });
    if (error)
      console.warn(
        "Password recovery provider response",
        providerDiagnostic(error),
      );
  } catch (error) {
    console.warn("Password recovery provider unavailable", diagnostic(error));
  }
  return { accepted: true } as const;
}

export async function resetPassword(
  input: PasswordRecoveryResetInput,
  request: Request,
) {
  // Rate limits persist only digests. The token and password remain provider
  // credentials and must never be stored in the application or logged.
  await limitRecovery(request, "reset", input.token);
  try {
    const { data, error } = await getAuth().resetPassword(input);
    if (error) {
      if (error.status === 429)
        throw new ApiError(429, "RATE_LIMITED", limited);
      if (error.status >= 500)
        throw new ApiError(503, "INTERNAL_ERROR", unavailable);
      throw new ApiError(
        422,
        "VALIDATION_ERROR",
        "The reset could not be completed. Check your password or request a new link.",
      );
    }
    if (data?.status !== true)
      throw new ApiError(503, "INTERNAL_ERROR", unavailable);
    return { reset: true } as const;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.warn("Password reset provider unavailable", diagnostic(error));
    throw new ApiError(503, "INTERNAL_ERROR", unavailable);
  }
}
