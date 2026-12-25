import { addVariableSchema } from "@/contracts/validation";
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { changeVariable } from "@/server/services/teams";

export const POST = protectedRoute("REP", async (request, _params, actor) => {
  const teamId = requireApprovedRepresentative(actor);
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
});
