import { isIP } from "node:net";
import { ApiError } from "./errors";

// Only trust an ingress configured to overwrite its client IP header. Never
// use arbitrary client-supplied X-Forwarded-For chains for rate limits.
export function trustedClientIp(
  request: Request,
  unavailableMessage: string,
): string | undefined {
  const header =
    process.env.REGISTRATION_CLIENT_IP_HEADER ||
    (process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : undefined);
  if (!header && process.env.NODE_ENV !== "production") return undefined;
  const value = header ? request.headers.get(header)?.trim() : undefined;
  if (!value || !isIP(value)) {
    throw new ApiError(503, "INTERNAL_ERROR", unavailableMessage);
  }
  return value;
}
