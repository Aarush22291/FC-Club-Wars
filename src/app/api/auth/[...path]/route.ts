import { getAuth } from "@/server/auth/neon";
import { getAppOrigin } from "@/server/env";
import { ApiError, errorResponse } from "@/server/http/errors";
import { assertMutationOrigin } from "@/server/http/origin";
import { readBoundedBody } from "@/server/http/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ path: string[] }> };
type Method = "GET" | "POST";

const allowed = new Set([
  "GET get-session",
  "POST sign-in/email",
  "POST sign-out",
]);

function authHandler(method: Method) {
  return async (request: Request, context: Context) => {
    try {
      const { path } = await context.params;
      if (!allowed.has(`${method} ${path.join("/")}`)) {
        throw new ApiError(
          404,
          "NOT_FOUND",
          "Authentication operation not found.",
        );
      }
      assertMutationOrigin(request, getAppOrigin());
      // The provider proxy eagerly reads the body. Bound it before forwarding.
      const body = await readBoundedBody(request, 64 * 1024);
      const forwarded = new Request(request.url, {
        method,
        headers: request.headers,
        ...(method === "POST" && body.length
          ? { body: new Uint8Array(body) }
          : {}),
        signal: request.signal,
      });
      const response = await getAuth()
        .handler()
        [method](forwarded, {
          params: Promise.resolve({ path }),
        });
      response.headers.set("Cache-Control", "no-store");
      response.headers.set("X-Content-Type-Options", "nosniff");
      // Browser authentication uses the HTTP-only session cookie.
      response.headers.delete("set-auth-jwt");
      response.headers.delete("set-auth-token");
      response.headers.delete("x-neon-ret-request-id");
      return response;
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export const GET = authHandler("GET");
export const POST = authHandler("POST");
