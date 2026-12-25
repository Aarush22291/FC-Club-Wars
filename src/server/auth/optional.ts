import "server-only";
import { ApiError } from "@/server/http/errors";
import { requireActor } from "./session";

export async function optionalActor(request: Request) {
  if (!request.headers.has("cookie")) return undefined;
  try {
    return await requireActor();
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status))
      return undefined;
    throw error;
  }
}
