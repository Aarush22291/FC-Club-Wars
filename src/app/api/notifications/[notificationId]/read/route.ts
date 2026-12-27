import { idSchema } from "@/contracts/validation";
import { requireActor } from "@/server/auth/session";
import { jsonData } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { readBoundedBody, readQuery, validate } from "@/server/http/validation";
import { markNotificationRead } from "@/server/services/notifications";

export const PUT = route<{ notificationId: string }>(
  async (request, params) => {
    const actor = await requireActor();
    readQuery(request);
    await readBoundedBody(request, 0);
    return jsonData(
      await markNotificationRead(
        actor,
        validate(idSchema, params.notificationId),
      ),
    );
  },
);
