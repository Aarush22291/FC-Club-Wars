import { constantSchema, idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { putConstants } from "@/server/services/teams";

export const PUT = protectedRoute<{ teamId: string }>(
  "ADMIN",
  async (request, params, actor) => {
    const teamId = validate(idSchema, params.teamId);
    const input = await readJson(request, constantSchema);
    return jsonData(
      await putConstants(actor, teamId, input.members, input.version),
    );
  },
);
