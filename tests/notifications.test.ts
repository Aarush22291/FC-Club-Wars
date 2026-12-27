import assert from "node:assert/strict";
import test from "node:test";
import {
  notificationCreateSchema,
  notificationSchema,
} from "../src/contracts/notifications";
import {
  adminNotificationApi,
  notificationApi,
} from "../src/lib/api/notifications";

const notice = {
  kind: "ANNOUNCEMENT",
  audience: "REP",
  title: " Club update ",
  message: " Check your roster. ",
} as const;
const publishAt = "2027-01-01T09:00:00.000Z";
const deadlineAt = "2027-01-01T10:00:00.000Z";

test("manual notification input distinguishes announcements, deadlines and generated review notices", () => {
  assert.deepEqual(notificationCreateSchema.parse(notice), {
    ...notice,
    title: "Club update",
    message: "Check your roster.",
  });
  assert.equal(
    notificationCreateSchema.safeParse({ ...notice, kind: "APPROVAL" }).success,
    false,
  );
  assert.equal(
    notificationCreateSchema.safeParse({ ...notice, kind: "PAYMENT_REJECTION" })
      .success,
    false,
  );
  assert.equal(
    notificationCreateSchema.safeParse({ ...notice, teamId: "anything" })
      .success,
    false,
  );
  assert.equal(
    notificationCreateSchema.safeParse({ ...notice, audience: "PUBLIC" })
      .success,
    false,
  );
  assert.equal(
    notificationCreateSchema.safeParse({
      ...notice,
      kind: "ANNOUNCEMENT",
      deadlineAt,
    }).success,
    false,
  );
  assert.equal(
    notificationCreateSchema.safeParse({ ...notice, kind: "DEADLINE" }).success,
    false,
  );
  assert.equal(
    notificationCreateSchema.safeParse({
      ...notice,
      kind: "DEADLINE",
      publishAt,
      deadlineAt: publishAt,
    }).success,
    false,
  );
  assert.equal(
    notificationCreateSchema.safeParse({
      ...notice,
      kind: "DEADLINE",
      publishAt,
      deadlineAt,
    }).success,
    true,
  );
  assert.equal(
    notificationCreateSchema.safeParse({ ...notice, publishAt: "tomorrow" })
      .success,
    false,
  );
  assert.equal(
    notificationCreateSchema.safeParse({ ...notice, title: " ", message: " " })
      .success,
    false,
  );
  assert.equal(
    notificationCreateSchema.safeParse({ ...notice, message: "x".repeat(2001) })
      .success,
    false,
  );
});

test("typed notification SDK exposes paged lists and a bodyless idempotent mark-read mutation", async (t) => {
  const id = "00000000-0000-4000-8000-000000000001";
  const row = {
    id,
    kind: notice.kind,
    title: "Club update",
    message: "Check your roster.",
    publishAt,
    deadlineAt: null,
    readAt: null,
  };
  const response = notificationSchema.parse({
    ...row,
    teamId: id,
    createdBy: "private-id",
  });
  assert.deepEqual(response, row);
  const seen: {
    path: string;
    method: string | undefined;
    body: BodyInit | null | undefined;
  }[] = [];
  const adminRow = {
    ...row,
    audience: "REP",
    createdAt: publishAt,
    createdBy: "fixture-admin",
    teamId: null,
  };
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({
        path: String(input),
        method: init?.method,
        body: init?.body,
      });
      if (String(input).endsWith("/read"))
        return Response.json({ data: { id, readAt: publishAt } });
      if (String(input).startsWith("/api/admin/notifications"))
        return Response.json({
          data: init?.method === "POST" ? adminRow : [adminRow],
        });
      return Response.json(
        { data: [row] },
        { headers: { "X-Next-Offset": "2" } },
      );
    },
  );
  const page = await notificationApi.list({ limit: 1, offset: 1 }).fetch();
  assert.equal(page.nextOffset, 2);
  assert.deepEqual(page.data, [row]);
  assert.deepEqual(await notificationApi.markRead(id), {
    id,
    readAt: publishAt,
  });
  assert.equal(
    (await adminNotificationApi.list({ limit: 10 }).get())[0].createdBy,
    "fixture-admin",
  );
  assert.equal((await adminNotificationApi.create(notice)).id, id);
  assert.deepEqual(
    seen.map(({ path, method }) => ({ path, method })),
    [
      { path: "/api/notifications?limit=1&offset=1", method: undefined },
      { path: `/api/notifications/${id}/read`, method: "PUT" },
      { path: "/api/admin/notifications?limit=10", method: undefined },
      { path: "/api/admin/notifications", method: "POST" },
    ],
  );
  assert.equal(seen[1].body, undefined);
  assert.deepEqual(JSON.parse(String(seen[3].body)), notice);
});
