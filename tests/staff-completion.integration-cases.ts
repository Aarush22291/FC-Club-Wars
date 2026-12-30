import assert from "node:assert/strict";
import type { Pool } from "pg";
import { chromium } from "playwright";
import sharp from "sharp";
import type {
  AttendanceTeam,
  Evaluation,
  Round,
  TeamDetail,
  TeamSummary,
} from "../src/contracts/models";
import type { Staff } from "../src/contracts/staff";
import type { RoundCompletion } from "../src/contracts/round-completion";

export async function exerciseStaffCompletion(
  baseUrl: string,
  origin: string,
  pool: Pool,
) {
  const admin = "fixture-admin",
    staffId = "fixture-delegated-staff",
    rep = "fixture-staff-team-rep";
  const call = (
    path: string,
    actor: string,
    method = "GET",
    body?: unknown,
    headers?: Record<string, string>,
  ) =>
    fetch(`${baseUrl}${path}`, {
      method,
      redirect: "manual",
      headers: {
        Cookie: `__Secure-neon-auth.session_token=${actor}`,
        Origin: origin,
        ...(body !== undefined && !(body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...headers,
      },
      body:
        body instanceof FormData
          ? body
          : body === undefined
            ? undefined
            : JSON.stringify(body),
    });
  async function data<T>(response: Response, status = 200): Promise<T> {
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    return body.data;
  }
  async function denied(response: Response, status: number, code?: string) {
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    if (code) assert.equal(body.error.code, code);
  }
  const staffPath = `/api/admin/staff/${staffId}`;
  const provision: { userId: string; permissions: string[] } = {
    userId: staffId,
    permissions: ["PAYMENTS"],
  };
  await denied(await call("/api/admin/staff", rep, "POST", provision), 403);
  await denied(
    await call("/api/admin/staff", admin, "POST", {
      ...provision,
      permissions: ["PAYMENTS", "PAYMENTS"],
    }),
    422,
  );
  const staff = await data<Staff>(
    await call("/api/admin/staff", admin, "POST", provision),
    201,
  );
  await denied(await call("/api/admin/staff", admin, "POST", provision), 409);
  assert.deepEqual(staff.permissions, ["PAYMENTS"]);
  assert.equal((await call("/api/admin/payments", staffId)).status, 200);
  await denied(await call("/api/admin/attendance?day=1", staffId), 403);
  await denied(await call("/api/judge/dashboard", staffId), 403);
  await denied(await call("/api/admin/teams", staffId), 403);
  await denied(await call("/api/admin/audit", staffId), 403);
  await denied(
    await call(staffPath, staffId, "PATCH", {
      permissions: ["ATTENDANCE"],
      isActive: true,
      version: staff.version,
    }),
    403,
  );
  // The earlier integration cases exercised their own synthetic teams. Make one
  // eligible club for exact completion counts without affecting those cases.
  const previous = await pool.query<{ id: string; version: number }>(
    "select id,version from teams where approval_status='APPROVED' and archived_at is null",
  );
  for (const team of previous.rows)
    assert.equal(
      (
        await call(
          `/api/admin/teams/${team.id}?version=${team.version}`,
          admin,
          "DELETE",
        )
      ).status,
      204,
    );
  const team = await data<TeamSummary>(
    await call("/api/admin/teams", admin, "POST", {
      name: "Staff Permission Fixture",
      representativeId: rep,
    }),
    201,
  );
  await data(
    await call(`/api/admin/teams/${team.id}/approval`, admin, "PATCH", {
      status: "APPROVED",
      version: team.version,
    }),
  );
  const detail = await data<TeamDetail>(await call("/api/teams/me", rep));
  const roster = await data<TeamDetail>(
    await call("/api/teams/me/roster/constant", rep, "PUT", {
      members: ["One", "Two", "Three", "Four"].map((name) => ({ name })),
      version: detail.version,
    }),
  );
  const form = new FormData();
  const image = await sharp({
    create: { width: 6, height: 6, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  form.set(
    "file",
    new Blob([Buffer.from(image)], { type: "image/png" }),
    "fixture.png",
  );
  const payment = await data<{ paymentId: string }>(
    await call("/api/teams/me/payment", rep, "POST", form),
    201,
  );
  assert.equal(
    (await call(`/api/admin/payments/${payment.paymentId}/evidence`, staffId))
      .status,
    200,
  );
  await data(
    await call(`/api/admin/payments/${payment.paymentId}`, staffId, "PATCH", {
      status: "VERIFIED",
      version: 1,
    }),
  );
  const updated = await data<Staff>(
    await call(staffPath, admin, "PATCH", {
      permissions: ["ATTENDANCE", "JUDGING"],
      isActive: true,
      version: staff.version,
    }),
  );
  await denied(
    await call(staffPath, admin, "PATCH", {
      permissions: [],
      isActive: false,
      version: staff.version,
    }),
    409,
    "VERSION_CONFLICT",
  );
  await denied(
    await call(`/api/admin/payments/${payment.paymentId}/evidence`, staffId),
    403,
  );
  const attendance = (
    await data<AttendanceTeam[]>(
      await call(`/api/admin/attendance?day=1&teamId=${team.id}`, staffId),
    )
  )[0];
  assert.ok(attendance.members.length);
  await data(
    await call("/api/admin/attendance", staffId, "PUT", {
      teamId: team.id,
      day: 1,
      version: attendance.version,
      marks: [
        { memberId: roster.rosters[0].constant[0].id, status: "PRESENT" },
      ],
    }),
  );
  assert.equal(
    (await call("/api/admin/attendance/export?day=1", staffId)).status,
    200,
  );
  assert.equal((await call("/api/judge/dashboard", staffId)).status, 200);
  assert.equal((await call("/staff", staffId)).status, 200);
  assert.equal((await call("/staff/attendance", staffId)).status, 200);
  assert.equal((await call("/staff/payments", staffId)).status, 307);
  assert.equal((await call("/judge", staffId)).status, 200);
  const judges = await data<
    { id: string; isActive: boolean; isStaff?: boolean }[]
  >(await call("/api/admin/judges", admin));
  assert.ok(judges.some((j) => j.id === staffId && j.isActive && j.isStaff));
  const rounds = await data<Round[]>(await call("/api/admin/rounds", admin));
  const order = Math.max(0, ...rounds.map((round) => round.order)) + 1;
  const create = async (name: string, order: number) =>
    data<Round>(
      await call("/api/admin/rounds", admin, "POST", {
        name,
        order,
        criteria: [{ name: "Fixture", maxScore: 10 }],
      }),
      201,
    );
  const first = await create("Completion fixture", order),
    second = await create("Switch fixture", order + 1);
  const old = rounds.find((round) => round.isActive);
  const active = await data<Round>(
    await call(`/api/admin/rounds/${first.id}/activate`, admin, "POST", {
      version: first.version,
      expectedActive: old ? { id: old.id, version: old.version } : null,
      incompleteReason: "Synthetic prior round teardown",
    }),
  );
  const reportPath = `/api/admin/rounds/${first.id}/completion`;
  let completion = await data<RoundCompletion>(await call(reportPath, admin));
  assert.equal(completion.requiredCount, 1);
  assert.equal(completion.completedCount, 0);
  assert.equal(completion.missing[0].teamId, team.id);
  assert.equal(completion.missing[0].reason, "UNASSIGNED");
  await denied(await call(reportPath, staffId), 403);
  const expectedActive = { id: first.id, version: active.version };
  await denied(
    await call(`/api/admin/rounds/${first.id}/deactivate`, admin, "POST", {
      version: active.version,
      expectedActive,
    }),
    409,
    "ROUND_INCOMPLETE",
  );
  await denied(
    await call(`/api/admin/rounds/${second.id}/activate`, admin, "POST", {
      version: second.version,
      expectedActive,
    }),
    409,
    "ROUND_INCOMPLETE",
  );
  const assignmentResponse = await call("/api/admin/judge-assignments", admin);
  const etag = assignmentResponse.headers.get("etag")!;
  const assignments =
    await data<{ teamId: string; judgeId: string }[]>(assignmentResponse);
  await data(
    await call(
      "/api/admin/judge-assignments",
      admin,
      "PUT",
      { assignments: [...assignments, { teamId: team.id, judgeId: staffId }] },
      { "If-Match": etag },
    ),
  );
  completion = await data<RoundCompletion>(await call(reportPath, admin));
  assert.equal(completion.missing[0].reason, "MISSING_EVALUATION");
  const evalPath = `/api/judge/evaluations/${team.id}/${first.id}`;
  const score = { scores: [{ criterionId: active.criteria[0].id, score: 7 }] };
  await denied(
    await call(evalPath, "fixture-judge", "PUT", score),
    403,
    "ASSIGNMENT_REQUIRED",
  );
  if (process.env.TEST_BROWSER === "1") {
    const browser = await chromium.launch({
      channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
      headless: true,
    });
    try {
      const pageFor = async (actor: string) => {
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 },
          ignoreHTTPSErrors: true,
          extraHTTPHeaders: { "x-test-ingress-ip": "192.0.2.56" },
        });
        await context.addCookies([
          {
            url: origin,
            name: "__Secure-neon-auth.session_token",
            value: actor,
            httpOnly: true,
            secure: true,
            sameSite: "Strict",
          },
        ]);
        return context.newPage();
      };
      const adminPage = await pageFor(admin);
      await adminPage.goto(`${origin}/admin/staff`);
      await adminPage
        .getByRole("heading", { name: "Staff permissions", exact: true })
        .waitFor();
      await adminPage
        .getByRole("button", { name: "Save staff access", exact: true })
        .waitFor();
      await adminPage.goto(`${origin}/admin/rounds`);
      await adminPage
        .getByRole("heading", {
          name: "Round completion: Completion fixture",
          exact: true,
        })
        .waitFor();
      await adminPage
        .getByText("0 of 1 eligible teams evaluated. 1 missing.", {
          exact: true,
        })
        .waitFor();
      const staffPage = await pageFor(staffId);
      await staffPage.goto(`${origin}/staff/attendance`);
      await staffPage
        .getByRole("heading", { name: "Attendance", exact: true })
        .waitFor();
      await staffPage.goto(`${origin}/judge`);
      await staffPage
        .getByRole("link", { name: "Staff Permission Fixture", exact: true })
        .waitFor();
      await staffPage.goto(`${origin}/staff/payments`);
      await staffPage.waitForURL(`${origin}/staff`);
    } finally {
      await browser.close();
    }
  }
  const evaluation = await data<Evaluation>(
    await call(evalPath, staffId, "PUT", score),
  );
  // Simulate a legacy partial evaluation in the scratch database. The report
  // must detect a missing criterion even when an evaluation row exists.
  await pool.query("delete from criterion_scores where evaluation_id=$1", [
    evaluation.id,
  ]);
  completion = await data<RoundCompletion>(await call(reportPath, admin));
  assert.equal(completion.missing[0].reason, "INCOMPLETE_EVALUATION");
  await data(
    await call(evalPath, staffId, "PUT", {
      ...score,
      version: evaluation.version,
    }),
  );
  completion = await data<RoundCompletion>(await call(reportPath, admin));
  assert.equal(completion.completedCount, 1);
  assert.equal(completion.missingCount, 0);
  assert.deepEqual(completion.missing, []);
  const switched = await data<Round>(
    await call(`/api/admin/rounds/${second.id}/activate`, admin, "POST", {
      version: second.version,
      expectedActive,
    }),
  );
  const revoked = await data<Staff>(
    await call(staffPath, admin, "PATCH", {
      permissions: ["ATTENDANCE"],
      isActive: true,
      version: updated.version,
    }),
  );
  await denied(await call("/api/judge/dashboard", staffId), 403);
  await denied(
    await call(
      `/api/judge/evaluations/${team.id}/${second.id}`,
      staffId,
      "PUT",
      { scores: [{ criterionId: switched.criteria[0].id, score: 8 }] },
    ),
    403,
  );
  assert.equal(
    (await call("/api/admin/attendance?day=1", staffId)).status,
    200,
  );
  const reason = "Synthetic exception for incomplete round";
  const closed = await data<Round>(
    await call(`/api/admin/rounds/${second.id}/deactivate`, admin, "POST", {
      version: switched.version,
      expectedActive: { id: second.id, version: switched.version },
      incompleteReason: reason,
    }),
  );
  assert.equal(closed.incompleteCloseReason, reason);
  assert.equal(closed.incompleteCloseMissingCount, 1);
  const { rows: audit } = await pool.query(
    "select actor_role, resource, \"before\", \"after\" from audit_events where (resource='app_users' and resource_id=$1) or (resource='rounds' and resource_id=$2) or actor_id=$1",
    [staffId, second.id],
  );
  assert.ok(
    audit.some(
      (row) =>
        row.resource === "app_users" &&
        row.before?.permissions?.includes("JUDGING") &&
        row.after?.permissions?.includes("ATTENDANCE") &&
        !row.after.permissions.includes("JUDGING"),
    ),
  );
  assert.ok(
    audit.some(
      (row) =>
        row.actor_role === "STAFF" && row.resource === "criterion_scores",
    ),
  );
  assert.ok(
    audit.some(
      (row) =>
        row.resource === "rounds" &&
        row.after?.incomplete_close_reason === reason &&
        row.after?.incomplete_close_missing_count === 1,
    ),
  );
  const noPermissions = await data<Staff>(
    await call(staffPath, admin, "PATCH", {
      permissions: [],
      isActive: true,
      version: revoked.version,
    }),
  );
  assert.equal((await call("/api/notifications", staffId)).status, 200);
  await denied(await call("/api/admin/attendance?day=1", staffId), 403);
  await data(
    await call(staffPath, admin, "PATCH", {
      permissions: [],
      isActive: false,
      version: noPermissions.version,
    }),
  );
  await denied(await call("/api/admin/attendance?day=1", staffId), 403);
}
