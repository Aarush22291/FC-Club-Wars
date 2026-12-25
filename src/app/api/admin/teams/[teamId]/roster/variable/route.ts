import { addVariableSchema, idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { changeVariable } from "@/server/services/teams";

export const POST = protectedRoute<{ teamId: string }>(
  "ADMIN",
  async (request, params, actor) => {
    const teamId = validate(idSchema, params.teamId);
    const input = await readJson(request, addVariableSchema);
    return jsonData(
      await changeVariable(
        actor,
        teamId,
        input.day,
        input.version,
        undefined,
        input.member,
      ),
      201,
    );
  },
);
