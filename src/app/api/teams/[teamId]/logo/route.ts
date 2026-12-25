import { idSchema } from "@/contracts/validation";
import { optionalActor } from "@/server/auth/optional";
import { ApiError } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { validate } from "@/server/http/validation";
import { readLogo } from "@/server/services/payments";

export const GET = route<{ teamId: string }>(async (request, params) => {
  const teamId = validate(idSchema, params.teamId);
  try {
    return await readLogo(undefined, teamId);
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      error.code !== "NOT_FOUND" ||
      !request.headers.has("cookie")
    )
      throw error;
    const actor = await optionalActor(request);
    if (!actor) throw error;
    return readLogo(actor, teamId);
  }
});
