import "server-only";
import { createNeonAuth } from "@neon/auth/next/server";
import {
  createAuthServer,
  extractNeonAuthCookies,
  type NeonAuthServer,
} from "@neon/auth/server";
import { headers } from "next/headers";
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

// Server Components cannot write response cookies. A fresh upstream read still
// validates the session; the mutable Route Handler path retains SDK renewal.
let readOnlyAuth: NeonAuthServer | undefined;

export function getReadOnlyAuth() {
  if (!readOnlyAuth) {
    const env = getAuthEnv();
    readOnlyAuth = createAuthServer({
      baseUrl: env.NEON_AUTH_BASE_URL,
      cookieSecret: env.NEON_AUTH_COOKIE_SECRET,
      log: { debug() {}, info() {}, warn() {}, error() {} },
      context: async () => {
        const requestHeaders = await headers();
        return {
          getCookies: () => extractNeonAuthCookies(requestHeaders),
          setCookie: () => {},
          getHeader: (name) => requestHeaders.get(name),
          getOrigin: () =>
            requestHeaders.get("origin") ||
            requestHeaders.get("referer")?.split("/").slice(0, 3).join("/") ||
            "",
          getFramework: () => "nextjs",
        };
      },
    });
  }
  return readOnlyAuth;
}
