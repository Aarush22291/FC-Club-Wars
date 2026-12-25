import {
  dayQuerySchema,
  idSchema,
  replaceVariableSchema,
  versionQuerySchema,
} from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, readQuery, validate } from "@/server/http/validation";
import { changeVariable } from "@/server/services/teams";

export const PATCH = protectedRoute<{ teamId: string; memberId: string }>(
  "ADMIN",
  async (request, params, actor) => {
    const teamId = validate(idSchema, params.teamId);
    const day = validate(dayQuerySchema, readQuery(request, "day").get("day"));
    const input = await readJson(request, replaceVariableSchema);
    return jsonData(
      await changeVariable(
        actor,
        teamId,
        day,
        input.version,
        validate(idSchema, params.memberId),
        input.replacement,
      ),
    );
  },
);
export const DELETE = protectedRoute<{ teamId: string; memberId: string }>(
  "ADMIN",
  async (request, params, actor) => {
    const teamId = validate(idSchema, params.teamId);
    const query = readQuery(request, "day", "version");
    const day = validate(dayQuerySchema, query.get("day"));
    const version = validate(versionQuerySchema, query.get("version"));
    return jsonData(
      await changeVariable(
        actor,
        teamId,
        day,
        version,
        validate(idSchema, params.memberId),
      ),
    );
  },
);
