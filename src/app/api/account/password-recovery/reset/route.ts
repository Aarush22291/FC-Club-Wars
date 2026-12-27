import { passwordRecoveryResetSchema } from "@/contracts/recovery";
import { jsonData } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { resetPassword } from "@/server/services/recovery";

export const POST = route(async (request) =>
  jsonData(
    await resetPassword(
      await readJson(request, passwordRecoveryResetSchema, 64 * 1024),
      request,
    ),
  ),
);
