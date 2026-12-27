import { representativeReassignmentSchema } from "@/contracts/recovery";
import { idSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import {
  getRepresentative,
  reassignRepresentative,
} from "@/server/services/representative";

type Params = { teamId: string };

export const GET = protectedRoute<Params>(
  "ADMIN",
  async (_request, params, actor) =>
    jsonData(await getRepresentative(actor, validate(idSchema, params.teamId))),
);

export const PATCH = protectedRoute<Params>(
  "ADMIN",
  async (request, params, actor) =>
    jsonData(
      await reassignRepresentative(
        actor,
        validate(idSchema, params.teamId),
        await readJson(request, representativeReassignmentSchema),
      ),
    ),
);
