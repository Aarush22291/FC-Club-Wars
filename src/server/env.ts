import "server-only";
import { z } from "zod";

const authConfig = z.object({
  NEON_AUTH_BASE_URL: z
    .url()
    .refine(
      (value) => new URL(value).protocol === "https:",
      "HTTPS is required",
    ),
  NEON_AUTH_COOKIE_SECRET: z.string().min(32),
});

export function getAuthEnv() {
  return authConfig.parse({
    NEON_AUTH_BASE_URL: process.env.NEON_AUTH_BASE_URL,
    NEON_AUTH_COOKIE_SECRET: process.env.NEON_AUTH_COOKIE_SECRET,
  });
}

export function getDatabaseUrl(): string {
  return z
    .url()
    .refine((value) =>
      ["postgresql:", "postgres:"].includes(new URL(value).protocol),
    )
    .parse(process.env.DATABASE_URL);
}

export function getAppOrigin(): string {
  const origin = z.url().parse(process.env.APP_ORIGIN);
  const parsed = new URL(origin);
  if (
    parsed.origin !== origin ||
    !["http:", "https:"].includes(parsed.protocol)
  ) {
    throw new Error("APP_ORIGIN must be an exact HTTP(S) origin.");
  }
  if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") {
    throw new Error("APP_ORIGIN must use HTTPS in production.");
  }
  return origin;
}
