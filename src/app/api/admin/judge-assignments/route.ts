import { assignmentsSchema } from "@/contracts/validation";
import { jsonData } from "@/server/http/errors";
import { protectedRoute } from "@/server/http/route";
import { readJson } from "@/server/http/validation";
import {
  assignmentsEtag,
  listAssignments,
  setAssignments,
} from "@/server/services/judges";

function response(assignments: Awaited<ReturnType<typeof listAssignments>>) {
  const result = jsonData(assignments);
  result.headers.set("ETag", assignmentsEtag(assignments));
  return result;
}
export const GET = protectedRoute("ADMIN", async (_request, _params, actor) =>
  response(await listAssignments(actor)),
);
export const PUT = protectedRoute("ADMIN", async (request, _params, actor) => {
  const { assignments } = await readJson(request, assignmentsSchema);
  return response(
    await setAssignments(actor, assignments, request.headers.get("if-match")),
  );
});
