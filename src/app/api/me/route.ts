import { requireActor } from "@/server/auth/session";
import { jsonData } from "@/server/http/errors";
import { route } from "@/server/http/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async () => jsonData(await requireActor()));
