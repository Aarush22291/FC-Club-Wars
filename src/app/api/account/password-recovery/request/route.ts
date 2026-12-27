import { passwordRecoveryRequestSchema } from "@/contracts/recovery";
import { jsonData } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { requestPasswordRecovery } from "@/server/services/recovery";

export const POST = route(async (request) =>
  jsonData(
    await requestPasswordRecovery(
      await readJson(request, passwordRecoveryRequestSchema, 64 * 1024),
      request,
    ),
  ),
);
