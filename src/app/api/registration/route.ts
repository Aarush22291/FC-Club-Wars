import { registrationSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { register } from "@/server/services/registration";

export const POST = route(async (request) =>
  jsonData(
    await register(await readJson(request, registrationSchema), request),
    201,
  ),
);
