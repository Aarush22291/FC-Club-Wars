import { requireApprovedRepresentative } from "@/server/auth/policy";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { uploadPayment } from "@/server/services/payments";
import { readImageUpload } from "@/server/storage/images";

export const POST = protectedRoute("REP", async (request, _params, actor) => {
  const teamId = requireApprovedRepresentative(actor);
  return jsonData(
    await uploadPayment(actor, teamId, await readImageUpload(request, false)),
    201,
  );
});
