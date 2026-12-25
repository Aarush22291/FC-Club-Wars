import { requireActor } from "@/server/auth/session";
import { errorResponse, jsonData } from "@/server/http/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    return jsonData(await requireActor());
  } catch (error) {
    return errorResponse(error);
  }
}

