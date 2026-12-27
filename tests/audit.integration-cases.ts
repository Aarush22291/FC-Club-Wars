import assert from "node:assert/strict";
import { Pool } from "pg";
import { auditEventsResponseSchema } from "../src/contracts/audit";

// Run after the full event-route exercise, which creates owner, representative,
// administrator, and judge mutations under the restricted runtime credential.
export async function exerciseAuditRoutes(
  baseUrl: string,
  pool: Pool,
  runtimeUrl: string,
) {
  const admin = "fixture-admin";
  const request = (path = "/api/admin/audit", id?: string) =>
    fetch(`${baseUrl}${path}`, {
      headers: id ? { Cookie: `__Secure-neon-auth.session_token=${id}` } : {},
    });
  async function readPage(params: Record<string, string>) {
    const response = await request(
      `/api/admin/audit?${new URLSearchParams(params)}`,
      admin,
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    return {
      events: auditEventsResponseSchema.parse(body.data),
      nextOffset: response.headers.get("x-next-offset"),
    };
  }

  assert.equal((await request()).status, 401);
  for (const actor of ["fixture-judge", "fixture-rep-pending"]) {
    assert.equal((await request("/api/admin/audit", actor)).status, 403);
  }
  assert.equal(
    (await request("/api/admin/audit?resource=unknown", admin)).status,
    422,
  );
  assert.equal(
    (await request("/api/admin/audit?resource=teams&resource=payments", admin))
      .status,
    422,
  );

  const page = await readPage({
    resource: "teams",
    actorId: admin,
    action: "UPDATE",
    limit: "200",
  });
  assert.ok(page.events.length > 0);
  assert.ok(
    page.events.every(
      (event) =>
        event.resource === "teams" &&
        event.actorId === admin &&
        event.actorRole === "ADMIN",
    ),
  );
  assert.ok(
    page.events.some(
      (event) =>
        event.before?.approval_status === "PENDING" &&
        event.after?.approval_status === "APPROVED",
    ),
  );
  assert.ok(
    page.events.some(
      (event) =>
        event.before?.archived_at === null &&
        typeof event.after?.archived_at === "string",
    ),
  );
  const firstPage = await readPage({ resource: "teams", limit: "1" });
  assert.equal(firstPage.events.length, 1);
  assert.equal(firstPage.nextOffset, "1");
  const nextPage = await readPage({
    resource: "teams",
    limit: "1",
    offset: "1",
  });
  assert.notEqual(firstPage.events[0].id, nextPage.events[0]?.id);

  const { events: scoreChanges } = await readPage({
    resource: "criterion_scores",
    actorId: "fixture-judge",
    action: "UPDATE",
    limit: "200",
  });
  // The event suite edits an existing score from 8.00 to 10.00 and 20.00 to 18.00.
  const score = scoreChanges.find(
    (event) =>
      event.before?.score_hundredths === 2000 &&
      event.after?.score_hundredths === 1800,
  );
  assert.ok(score, "a judge edit must retain the prior and resulting score");
  assert.equal(score.actorRole, "JUDGE");
  assert.ok(score.resourceId.includes(":"));
  const { events: grouped } = await readPage({
    transactionId: score.transactionId,
  });
  assert.ok(
    grouped.some(
      (event) =>
        event.resource === "evaluations" &&
        event.action === "UPDATE" &&
        event.actorId === score.actorId,
    ),
  );
  assert.ok(
    grouped.every((event) => event.transactionId === score.transactionId),
  );
  const { events: resourceHistory } = await readPage({
    resource: score.resource,
    resourceId: score.resourceId,
  });
  assert.ok(
    resourceHistory.some(
      (event) => event.action === "INSERT" && event.before === null,
    ),
  );
  assert.ok(
    resourceHistory.every((event) => event.resourceId === score.resourceId),
  );

  const { events: paymentChanges } = await readPage({
    resource: "payments",
    actorId: admin,
    action: "UPDATE",
  });
  assert.ok(
    paymentChanges.some(
      (event) =>
        event.before?.status === "PENDING" &&
        event.after?.status === "REJECTED",
    ),
  );
  assert.ok(
    paymentChanges.every(
      (event) =>
        event.before?.has_evidence === true &&
        event.after?.has_evidence === true,
    ),
  );
  const {
    rows: [privateKeys],
  } = await pool.query<{ count: string }>(`
    select count(*)::text as count from public.audit_events
    where "before" ?| array['logo_key','evidence_key'] or "after" ?| array['logo_key','evidence_key']
  `);
  assert.equal(
    privateKeys.count,
    "0",
    "raw object keys must not enter audit snapshots",
  );
  const {
    rows: [maintenance],
  } = await pool.query<{ count: string }>(`
    select count(*)::text as count from public.audit_events
    where resource='teams' and action='UPDATE' and actor_id is null and actor_role is null
  `);
  assert.ok(
    Number(maintenance.count) > 0,
    "direct writes have no claimed application actor",
  );

  // Audit rows and the mutation must be rolled back together, even after the
  // trigger has successfully inserted its history.
  const client = await pool.connect();
  try {
    const auditCount = async () =>
      (
        await client.query<{ count: string }>(
          "select count(*)::text as count from public.audit_events",
        )
      ).rows[0].count;
    const before = await auditCount();
    await client.query("BEGIN");
    await client.query(
      "update event_settings set leaderboard_public = not leaderboard_public where id=1",
    );
    assert.equal(BigInt(await auditCount()), BigInt(before) + 1n);
    await client.query("ROLLBACK");
    assert.equal(await auditCount(), before);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }

  // A compromised runtime credential cannot directly manufacture, erase, or
  // rewrite audit events. The trigger has authority to append them separately.
  const runtime = new Pool({ connectionString: runtimeUrl, max: 1 });
  try {
    assert.ok(
      (await runtime.query("select id from audit_events limit 1")).rowCount,
    );
    await assert.rejects(
      runtime.query("insert into audit_events default values"),
      { code: "42501" },
    );
    await assert.rejects(
      runtime.query(
        "update audit_events set resource_id='rewritten' where false",
      ),
      { code: "42501" },
    );
    await assert.rejects(
      runtime.query("delete from audit_events where false"),
      { code: "42501" },
    );
    const {
      rows: [privileges],
    } = await runtime.query<{ truncate: boolean; execute: boolean }>(
      "select has_table_privilege(current_user,'public.audit_events','TRUNCATE') as truncate, has_function_privilege(current_user,'public.record_club_wars_audit()','EXECUTE') as execute",
    );
    assert.deepEqual(privileges, { truncate: false, execute: false });
  } finally {
    await runtime.end();
  }
}
