import { requireApprovedRepresentative } from "@/server/auth/policy";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { precheckUpload, uploadLogo } from "@/server/services/payments";
import { readImageUpload } from "@/server/storage/images";

export const POST = protectedRoute("REP", async (request, _params, actor) => {
  const teamId = requireApprovedRepresentative(actor);
  await precheckUpload(actor, teamId, false);
  return jsonData(
    await uploadLogo(actor, teamId, await readImageUpload(request, true)),
  );
});
