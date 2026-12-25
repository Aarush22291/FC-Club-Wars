import {
  dayQuerySchema,
  idSchema,
  replaceVariableSchema,
  versionQuerySchema,
} from "@/contracts/validation";
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { changeVariable } from "@/server/services/teams";

export const PATCH = protectedRoute<{ memberId: string }>(
  "REP",
  async (request, params, actor) => {
    const teamId = requireApprovedRepresentative(actor);
    const day = validate(
      dayQuerySchema,
      new URL(request.url).searchParams.get("day"),
    );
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
export const DELETE = protectedRoute<{ memberId: string }>(
  "REP",
  async (request, params, actor) => {
    const teamId = requireApprovedRepresentative(actor);
    const query = new URL(request.url).searchParams;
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
