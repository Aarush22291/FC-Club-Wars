import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { z } from "zod";
import type { registrationSchema } from "@/contracts/validation";
import { getDb } from "@/db";
import { registrationLimits } from "@/db/schema";
import { getAuth } from "@/server/auth/neon";
import { getIdentity } from "@/server/auth/session";
import { ApiError } from "@/server/http/errors";
import { registerTeam } from "./teams";

async function limitRegistration(email: string) {
  const key = createHash("sha256").update(email).digest("hex");
  const windowStart = new Date(Math.floor(Date.now() / 600_000) * 600_000);
  const allowed = await getDb().transaction(async (tx) => {
    for (const [bucket, limit] of [
      ["global", 500],
      [key, 8],
    ] as const) {
      const [row] = await tx
        .insert(registrationLimits)
        .values({ key: bucket, windowStart, count: 1 })
        .onConflictDoUpdate({
          target: registrationLimits.key,
          set: {
            windowStart,
            count: sql`case when ${registrationLimits.windowStart} = ${windowStart.toISOString()}::timestamptz then ${registrationLimits.count} + 1 else 1 end`,
          },
        })
        .returning({ count: registrationLimits.count });
      if (row.count > limit) return false;
    }
    return true;
  });
  if (!allowed)
    throw new ApiError(
      429,
      "RATE_LIMITED",
      "Too many registration attempts. Try again later.",
    );
}

export async function register(input: z.infer<typeof registrationSchema>) {
  await limitRegistration(input.email);
  const identity = await getIdentity();
  if (identity) {
    if (identity.email.toLowerCase() !== input.email)
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Use the email of your signed-in account.",
      );
    return registerTeam(identity.id, input.clubName);
  }
  if (!input.password)
    throw new ApiError(
      422,
      "VALIDATION_ERROR",
      "Sign in or supply credentials to register.",
    );
  const { data, error } = await getAuth().signUp.email({
    email: input.email,
    password: input.password,
    name: input.repName,
  });
  // A successful credential account is recoverable by signing in and repeating the registration.
  // Without a provider session token, the identity must complete verification/sign-in before claiming a team.
  if (error || !data?.user || !data.token)
    throw new ApiError(
      409,
      "DUPLICATE_RESOURCE",
      "Unable to finish registration. Sign in or complete email verification and try again.",
    );
  return registerTeam(data.user.id, input.clubName);
}
