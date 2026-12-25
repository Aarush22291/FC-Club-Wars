import {
  idSchema,
  teamUpdateSchema,
  versionQuerySchema,
} from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, readQuery, validate } from "@/server/http/validation";
import {
  archiveTeam,
  getTeamDetail,
  updateTeam,
} from "@/server/services/teams";

type Params = { teamId: string };
export const GET = protectedRoute<Params>(
  "ADMIN",
  async (_request, params, actor) =>
    jsonData(await getTeamDetail(actor, validate(idSchema, params.teamId))),
);
export const PATCH = protectedRoute<Params>(
  "ADMIN",
  async (request, params, actor) => {
    const input = await readJson(request, teamUpdateSchema);
    return jsonData(
      await updateTeam(
        actor,
        validate(idSchema, params.teamId),
        input.name,
        input.version,
      ),
    );
  },
);
export const DELETE = protectedRoute<Params>(
  "ADMIN",
  async (request, params, actor) => {
    await archiveTeam(
      actor,
      validate(idSchema, params.teamId),
      validate(
        versionQuerySchema,
        readQuery(request, "version").get("version"),
      ),
    );
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  },
);
