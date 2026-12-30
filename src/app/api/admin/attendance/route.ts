import { jsonPage, readListPage } from "@/server/http/pagination";
import {
  attendanceInputSchema,
  dayQuerySchema,
  idSchema,
} from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { permittedRoute } from "@/server/http/route";
import { readJson, validate } from "@/server/http/validation";
import { listAttendance, markAttendance } from "@/server/services/attendance";

export const GET = permittedRoute(
  "ATTENDANCE",
  async (request, _params, actor) => {
    const query = new URL(request.url).searchParams;
    const page = readListPage(request, "day", "teamId");
    return jsonPage(
      await listAttendance(
        actor,
        validate(dayQuerySchema, query.get("day")),
        validate(idSchema.optional(), query.get("teamId") ?? undefined),
        page,
      ),
      page,
    );
  },
);
export const PUT = permittedRoute(
  "ATTENDANCE",
  async (request, _params, actor) =>
    jsonData(
      await markAttendance(
        actor,
        await readJson(request, attendanceInputSchema),
      ),
    ),
);
