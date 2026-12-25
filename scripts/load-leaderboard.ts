import { loadEnvConfig } from "@next/env";
import { setTimeout as delay } from "node:timers/promises";

loadEnvConfig(process.cwd());

async function main() {
  const concurrency = Number(process.env.LOAD_CONCURRENCY);
  const duration = Number(process.env.LOAD_DURATION_SECONDS);
  if (
    !Number.isSafeInteger(concurrency) ||
    concurrency <= 0 ||
    !Number.isSafeInteger(duration) ||
    duration <= 0
  ) {
    throw new Error(
      "Provide the agreed LOAD_CONCURRENCY and LOAD_DURATION_SECONDS.",
    );
  }
  if (
    !process.env.APP_ORIGIN ||
    !process.env.NEON_BRANCH ||
    !["development", "staging", "test"].includes(
      process.env.NEON_BRANCH.toLowerCase(),
    )
  ) {
    throw new Error(
      "Use an approved non-production environment for the load rehearsal.",
    );
  }

  const url = new URL("/api/leaderboard", process.env.APP_ORIGIN);
  const initial = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!initial.ok)
    throw new Error(
      `Initial leaderboard request returned HTTP ${initial.status}.`,
    );
  const initialBody = await initial.json();
  if (
    initialBody.data?.public !== true ||
    !Array.isArray(initialBody.data?.entries)
  )
    throw new Error(
      "Publish the synthetic staging leaderboard before the load rehearsal.",
    );

  const deadline = Date.now() + duration * 1000;
  const timings: number[] = [];
  let errors = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async (_, index) => {
      // Model independently staggered clients using the same one-second polling interval as the UI.
      await delay(Math.floor((index * 1000) / concurrency));
      while (Date.now() < deadline) {
        const begun = performance.now();
        try {
          const response = await fetch(url, {
            cache: "no-store",
            signal: AbortSignal.timeout(10_000),
          });
          const result = await response.json();
          if (
            !response.ok ||
            result.data?.public !== true ||
            !Array.isArray(result.data?.entries)
          )
            errors++;
          else timings.push(performance.now() - begun);
        } catch {
          errors++;
        }
        const wait = Math.min(1000, deadline - Date.now());
        if (wait > 0) await delay(wait);
      }
    }),
  );
  timings.sort((a, b) => a - b);
  const percentile = (p: number) =>
    timings.length
      ? Math.round(timings[Math.ceil(timings.length * p) - 1])
      : null;
  console.log(
    JSON.stringify(
      {
        concurrency,
        durationSeconds: duration,
        succeeded: timings.length,
        errors,
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        maxMs: timings.length ? Math.round(timings[timings.length - 1]) : null,
      },
      null,
      2,
    ),
  );
  if (errors) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(
    "Load rehearsal could not run. Verify the approved test environment, published synthetic leaderboard and agreed load settings.",
    error instanceof Error && error.constructor === Error && !error.cause
      ? error.message
      : error instanceof Error
        ? error.name
        : "Unknown failure",
  );
  process.exitCode = 1;
});
