import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { TeamSummary } from "../src/contracts/models";
import type {
  AdminNotification,
  Notification,
  NotificationReadReceipt,
} from "../src/contracts/notifications";

export async function exerciseNotificationRoutes(
  baseUrl: string,
  origin: string,
  pool: Pool,
) {
  const admin = "fixture-admin";
  const rep = "fixture-notification-rep";
  const pendingRep = "fixture-rep-pending";
  const otherRep = "fixture-rep-rejected";
  const judge = "fixture-judge";
  const call = (path: string, id?: string, method = "GET", body?: unknown) =>
    fetch(`${baseUrl}${path}`, {
      method,
      redirect: "manual",
      headers: {
        ...(id ? { Cookie: `__Secure-neon-auth.session_token=${id}` } : {}),
        ...(method !== "GET" ? { Origin: origin } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  async function data<T>(response: Response, expected = 200): Promise<T> {
    const body = await response.json();
    assert.equal(response.status, expected, JSON.stringify(body));
    assert.equal(response.headers.get("cache-control"), "no-store");
    return body.data;
  }
  async function denied(response: Response, status: number, code: string) {
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    assert.equal(body.error.code, code);
  }
  const inbox = async (id: string) =>
    data<Notification[]>(await call("/api/notifications?limit=200", id));
  const markPath = (id: string) => `/api/notifications/${id}/read`;
  const manual = {
    kind: "ANNOUNCEMENT",
    audience: "ALL",
    title: "Fixture announcement",
    message: "Synthetic event information",
  };
  const publish = async (notice: Record<string, unknown>) =>
    data<AdminNotification>(
      await call("/api/admin/notifications", admin, "POST", notice),
      201,
    );
  await denied(await call("/api/notifications"), 401, "UNAUTHENTICATED");
  await denied(await call("/api/admin/notifications", judge), 403, "FORBIDDEN");
  await denied(
    await call("/api/admin/notifications", pendingRep, "POST", manual),
    403,
    "FORBIDDEN",
  );
  await denied(
    await call("/api/admin/notifications", admin, "POST", {
      ...manual,
      kind: "APPROVAL",
    }),
    422,
    "VALIDATION_ERROR",
  );
  await denied(
    await call("/api/admin/notifications", admin, "POST", {
      ...manual,
      kind: "DEADLINE",
    }),
    422,
    "VALIDATION_ERROR",
  );
  await denied(
    await call("/api/admin/notifications", admin, "POST", {
      ...manual,
      kind: "DEADLINE",
      deadlineAt: "2000-01-01T00:00:00.000Z",
    }),
    422,
    "VALIDATION_ERROR",
  );

  const team = await data<TeamSummary>(
    await call("/api/admin/teams", admin, "POST", {
      name: `Notification Fixture ${randomUUID()}`,
      representativeId: rep,
    }),
    201,
  );
  const created = await publish(manual);
  const judgeOnly = await publish({
    ...manual,
    audience: "JUDGE",
    title: "Judge fixture",
  });
  const scheduled = await publish({
    ...manual,
    kind: "DEADLINE",
    audience: "REP",
    title: "Future deadline fixture",
    publishAt: new Date(Date.now() + 86400_000).toISOString(),
    deadlineAt: new Date(Date.now() + 172800_000).toISOString(),
  });
  const immediateDeadline = await publish({
    ...manual,
    kind: "DEADLINE",
    audience: "REP",
    title: "Current deadline fixture",
    deadlineAt: new Date(Date.now() + 86400_000).toISOString(),
  });
  const visibleToPending = await inbox(pendingRep);
  assert.ok(visibleToPending.some((row) => row.id === created.id));
  assert.ok(visibleToPending.some((row) => row.id === immediateDeadline.id));
  assert.ok(
    !visibleToPending.some(
      (row) => row.id === judgeOnly.id || row.id === scheduled.id,
    ),
  );
  assert.ok((await inbox(judge)).some((row) => row.id === judgeOnly.id));
  assert.ok(
    !(await inbox(judge)).some((row) => row.id === immediateDeadline.id),
  );
  await denied(
    await call(markPath(scheduled.id), pendingRep, "PUT"),
    404,
    "NOT_FOUND",
  );
  await denied(
    await call(markPath(judgeOnly.id), pendingRep, "PUT"),
    404,
    "NOT_FOUND",
  );
  await denied(
    await call(markPath(created.id), pendingRep, "PUT", { unexpected: true }),
    413,
    "VALIDATION_ERROR",
  );
  const [receiptA, receiptB] = await Promise.all([
    call(markPath(created.id), pendingRep, "PUT").then((response) =>
      data<NotificationReadReceipt>(response),
    ),
    call(markPath(created.id), pendingRep, "PUT").then((response) =>
      data<NotificationReadReceipt>(response),
    ),
  ]);
  assert.equal(receiptA.readAt, receiptB.readAt);
  assert.equal(
    (await inbox(pendingRep)).find((row) => row.id === created.id)?.readAt,
    receiptA.readAt,
  );
  assert.equal(
    (await inbox(otherRep)).find((row) => row.id === created.id)?.readAt,
    null,
  );

  const approvalPath = `/api/admin/teams/${team.id}/approval`;
  const rejected = await data<TeamSummary>(
    await call(approvalPath, admin, "PATCH", {
      status: "REJECTED",
      reason: "Synthetic reason",
      version: team.version,
    }),
  );
  const notice = (await inbox(rep)).find((row) => row.kind === "APPROVAL");
  assert.equal(notice?.title, "Registration rejected");
  assert.ok(notice && !("teamId" in notice) && !("createdBy" in notice));
  assert.ok(!(await inbox(otherRep)).some((row) => row.id === notice.id));
  await denied(
    await call(markPath(notice.id), otherRep, "PUT"),
    404,
    "NOT_FOUND",
  );
  const stillRejected = await data<TeamSummary>(
    await call(approvalPath, admin, "PATCH", {
      status: "REJECTED",
      version: rejected.version,
    }),
  );
  assert.equal(
    (await inbox(rep)).filter((row) => row.kind === "APPROVAL").length,
    1,
  );
  await denied(
    await call(approvalPath, admin, "PATCH", {
      status: "APPROVED",
      version: rejected.version,
    }),
    409,
    "VERSION_CONFLICT",
  );
  assert.equal(
    (await inbox(rep)).filter((row) => row.kind === "APPROVAL").length,
    1,
  );
  await data<TeamSummary>(
    await call(approvalPath, admin, "PATCH", {
      status: "APPROVED",
      version: stillRejected.version,
    }),
  );
  assert.equal(
    (await inbox(rep)).filter((row) => row.kind === "APPROVAL").length,
    2,
  );

  // Preserve the normal payment-review API. This fixture is synthetic and only
  // persists a key in the isolated database; no external storage is involved.
  const {
    rows: [payment],
  } = await pool.query<{ id: string }>(
    "insert into payments(team_id,evidence_key) values($1,$2) returning id",
    [team.id, `payment/${team.id}/fixture.webp`],
  );
  const paymentPath = `/api/admin/payments/${payment.id}`;
  await data(
    await call(paymentPath, admin, "PATCH", {
      status: "REJECTED",
      reason: "Synthetic evidence needs a correction",
      version: 1,
    }),
  );
  assert.ok((await inbox(rep)).some((row) => row.kind === "PAYMENT_REJECTION"));
  assert.ok(
    !(await inbox(otherRep)).some((row) => row.kind === "PAYMENT_REJECTION"),
  );
  await denied(
    await call(paymentPath, admin, "PATCH", { status: "REJECTED", version: 1 }),
    409,
    "VERSION_CONFLICT",
  );
  assert.equal(
    (await inbox(rep)).filter((row) => row.kind === "PAYMENT_REJECTION").length,
    1,
  );

  const first = await call("/api/admin/notifications?limit=1", admin);
  assert.equal(first.headers.get("x-next-offset"), "1");
  const firstRows = await data<AdminNotification[]>(first);
  const secondRows = await data<AdminNotification[]>(
    await call("/api/admin/notifications?limit=1&offset=1", admin),
  );
  assert.notEqual(firstRows[0].id, secondRows[0].id);
  assert.ok(
    (
      await data<AdminNotification[]>(
        await call("/api/admin/notifications?limit=200", admin),
      )
    ).some((row) => row.id === scheduled.id),
  );
  await denied(
    await call("/api/notifications?limit=1&limit=2", rep),
    422,
    "VALIDATION_ERROR",
  );
}
