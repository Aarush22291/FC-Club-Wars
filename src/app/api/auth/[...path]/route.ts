import { getAuth } from "@/server/auth/neon";
import { getAppOrigin } from "@/server/env";
import { errorResponse } from "@/server/http/errors";
import { assertMutationOrigin } from "@/server/http/origin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ path: string[] }> };
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

function authHandler(method: Method) {
  return async (request: Request, context: Context) => {
    try {
      assertMutationOrigin(request, getAppOrigin());
      const response = await getAuth().handler()[method](request, context);
      response.headers.set("Cache-Control", "no-store");
      return response;
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export const GET = authHandler("GET");
export const POST = authHandler("POST");
export const PUT = authHandler("PUT");
export const PATCH = authHandler("PATCH");
export const DELETE = authHandler("DELETE");
