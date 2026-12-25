import "server-only";
import { createNeonAuth } from "@neon/auth/next/server";
import { getAuthEnv } from "@/server/env";

let auth: ReturnType<typeof createNeonAuth> | undefined;

export function getAuth() {
  if (!auth) {
    const env = getAuthEnv();
    auth = createNeonAuth({
      baseUrl: env.NEON_AUTH_BASE_URL,
      cookies: { secret: env.NEON_AUTH_COOKIE_SECRET },
      logLevel: "silent",
    });
  }
  return auth;
}

