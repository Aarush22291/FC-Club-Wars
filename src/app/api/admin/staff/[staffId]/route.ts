import { staffUpdateSchema } from "@/contracts/staff";
import { authIdSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { updateStaff } from "@/server/services/staff";

export const PATCH = protectedRoute<{ staffId: string }>(
  "ADMIN",
  async (request, params, actor) =>
    jsonData(
      await updateStaff(
        actor,
        validate(authIdSchema, params.staffId),
        await readJson(request, staffUpdateSchema),
      ),
    ),
);
