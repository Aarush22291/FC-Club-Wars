import { constantSchema } from "@/contracts/validation";
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { putConstants } from "@/server/services/teams";

export const PUT = protectedRoute("REP", async (request, _params, actor) => {
  const teamId = requireApprovedRepresentative(actor);
  const input = await readJson(request, constantSchema);
  return jsonData(
    await putConstants(actor, teamId, input.members, input.version),
  );
});
