import { ApiError } from "./errors";

export function assertMutationOrigin(
  request: Request,
  expectedOrigin: string,
): void {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;

  if (request.headers.get("origin") !== expectedOrigin) {
    throw new ApiError(403, "FORBIDDEN", "Request origin is not allowed.");
  }
}
