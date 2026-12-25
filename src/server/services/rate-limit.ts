import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { expiredRateLimitsQuery } from "@/db/rate-limit-maintenance";
import { registrationLimits } from "@/db/schema";
import { ApiError } from "@/server/http/errors";
import { diagnostic } from "@/server/http/diagnostics";

export async function limitBucket(key: string, limit: number) {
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

// Bounded opportunistic cleanup scales with the traffic that creates buckets.
// Expired buckets are ephemeral. Never remove active windows.
export async function pruneRateLimits(limit = 1000) {
  await getDb().execute(expiredRateLimitsQuery(limit));
}

export async function maybePruneRateLimits() {
  if (Math.random() >= 1 / 32) return;
  try {
    await pruneRateLimits();
  } catch (error) {
    console.warn("Rate limit cleanup deferred", diagnostic(error));
  }
}
