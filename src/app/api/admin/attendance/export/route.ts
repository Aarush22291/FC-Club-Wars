import { dayQuerySchema, idSchema } from "@/contracts/validation";
import { permittedRoute } from "@/server/http/route";
import { readQuery, validate } from "@/server/http/validation";
import { listAttendance } from "@/server/services/attendance";
import { attendanceCsvStream } from "@/server/services/csv";

export const GET = permittedRoute(
  "ATTENDANCE",
  async (request, _params, actor) => {
    const query = readQuery(request, "day", "teamId");
    const day = validate(dayQuerySchema, query.get("day"));
    const rows = await listAttendance(
      actor,
      day,
      validate(idSchema.optional(), query.get("teamId") ?? undefined),
    );
    return new Response(attendanceCsvStream(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="attendance-day-${day}.csv"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
);
