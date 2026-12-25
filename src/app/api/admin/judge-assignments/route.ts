import { assignmentsSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import { listAssignments, setAssignments } from "@/server/services/judges";

export const GET = protectedRoute("ADMIN", async (_request, _params, actor) =>
  jsonData(await listAssignments(actor)),
);
export const PUT = protectedRoute("ADMIN", async (request, _params, actor) => {
  const { assignments } = await readJson(request, assignmentsSchema);
  return jsonData(await setAssignments(actor, assignments));
});
