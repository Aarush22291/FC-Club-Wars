import { idSchema, memberUpdateSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { updateMember } from "@/server/services/teams";

export const PATCH = protectedRoute<{ teamId: string; memberId: string }>(
  "ADMIN",
  async (request, params, actor) => {
    const input = await readJson(request, memberUpdateSchema);
    return jsonData(
      await updateMember(
        actor,
        validate(idSchema, params.teamId),
        validate(idSchema, params.memberId),
        input.name,
        input.version,
      ),
    );
  },
);
