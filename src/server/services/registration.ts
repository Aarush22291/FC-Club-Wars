import "server-only";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { sql } from "drizzle-orm";
import type { z } from "zod";
import type { registrationSchema } from "@/contracts/validation";
import { getDb } from "@/db";
import { registrationLimits } from "@/db/schema";
import { getAuth } from "@/server/auth/neon";
import { getIdentity } from "@/server/auth/session";
import { ApiError } from "@/server/http/errors";
import { registerTeam } from "./teams";

// Trust client addresses only from a platform or explicitly configured ingress
// that overwrites this header. Never use an arbitrary X-Forwarded-For value.
function trustedClientIp(request: Request): string | undefined {
  const header =
    process.env.REGISTRATION_CLIENT_IP_HEADER ||
    (process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : undefined);
  if (!header && process.env.NODE_ENV !== "production") return undefined;
  const value = header ? request.headers.get(header)?.trim() : undefined;
  if (!value || !isIP(value)) {
    // A configured ingress must attach a verified address; do not silently
    // bypass its quota when the header is missing or malformed.
    throw new ApiError(
      503,
      "INTERNAL_ERROR",
      "Registration is temporarily unavailable.",
    );
  }
  return value;
}

async function limitBucket(key: string, limit: number) {
  const windowStart = new Date(Math.floor(Date.now() / 600_000) * 600_000);
  const [row] = await getDb()
    .insert(registrationLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: registrationLimits.key,
      set: {
        windowStart: sql`greatest(${registrationLimits.windowStart}, excluded.window_start)`,
        count: sql`case when ${registrationLimits.windowStart} >= excluded.window_start then least(${registrationLimits.count}, ${limit}) + 1 else 1 end`,
      },
    })
    .returning({ count: registrationLimits.count });
  if (row.count > limit)
    throw new ApiError(
      429,
      "RATE_LIMITED",
      "Too many registration attempts. Try again later.",
    );
}

async function limitAnonymousRegistration(email: string, request: Request) {
  const ip = trustedClientIp(request);
  if (ip) {
    await limitBucket(
      `ip:${createHash("sha256").update(ip).digest("hex")}`,
      30,
    );
  }
  // Retain the existing hashed email bucket so limits survive deployment.
  await limitBucket(createHash("sha256").update(email).digest("hex"), 8);
}

export async function register(
  input: z.infer<typeof registrationSchema>,
  request: Request,
) {
  const identity = await getIdentity();
  if (identity) {
    if (identity.email.toLowerCase() !== input.email)
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Use the email of your signed-in account.",
      );
    // An authenticated recovery must not be blocked by someone else's email quota.
    return registerTeam(identity.id, input.clubName);
  }
  if (!input.password)
    throw new ApiError(
      422,
      "VALIDATION_ERROR",
      "Sign in or supply credentials to register.",
    );

  await limitAnonymousRegistration(input.email, request);
  const { data, error } = await getAuth().signUp.email({
    email: input.email,
    password: input.password,
    name: input.repName,
  });
  if (error) {
    if (error.status >= 500) {
      console.warn("Registration provider unavailable", {
        status: error.status,
      });
      throw new ApiError(
        503,
        "INTERNAL_ERROR",
        "Authentication is temporarily unavailable. Try again later.",
      );
    }
    if (error.status === 429) {
      throw new ApiError(
        429,
        "RATE_LIMITED",
        "Too many registration attempts. Try again later.",
      );
    }
    // The SDK normalizes Better Auth codes to snake_case, sometimes changing
    // HTTP status (e.g. INVALID_PASSWORD -> invalid_credentials / 401).
    const code = error.code?.toLowerCase();
    const recoverable =
      error.status === 409 ||
      [
        "user_already_exists",
        "user_already_exists_use_another_email",
        "email_not_confirmed",
        "email_not_verified",
      ].includes(code ?? "");
    if (!recoverable) {
      const invalidInput = [
        "invalid_credentials",
        "weak_password",
        "email_address_invalid",
        "validation_failed",
      ].includes(code ?? "");
      if (!invalidInput && (error.status === 401 || error.status === 403)) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Registration is currently unavailable for this account.",
        );
      }
      throw new ApiError(
        422,
        "VALIDATION_ERROR",
        "Unable to register with these credentials. Check your information and try again.",
      );
    }
  }
  // A successful provider account without a usable token is recovered via sign-in.
  if (error || !data?.user || !data.token) {
    throw new ApiError(
      409,
      "DUPLICATE_RESOURCE",
      "Unable to finish registration. Sign in or complete email verification and try again.",
    );
  }
  return registerTeam(data.user.id, input.clubName);
}
