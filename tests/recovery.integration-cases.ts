import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { Me, TeamDetail, TeamSummary } from "../src/contracts/models";
import type { Representative } from "../src/contracts/recovery";

export async function exerciseRecoveryRoutes(
  baseUrl: string,
  origin: string,
  pool: Pool,
) {
  const admin = "fixture-admin";
  const oldRep = "fixture-recovery-other";
  const replacement = "fixture-recovery-target";
  const requestPath = "/api/account/password-recovery/request";
  const resetPath = "/api/account/password-recovery/reset";
  const call = (
    path: string,
    id?: string,
    method = "GET",
    body?: unknown,
    headers?: Record<string, string>,
  ) =>
    fetch(`${baseUrl}${path}`, {
      method,
      redirect: "manual",
      headers: {
        ...(id ? { Cookie: `__Secure-neon-auth.session_token=${id}` } : {}),
        ...(method === "GET" ? {} : { Origin: origin }),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        "x-test-ingress-ip": "192.0.2.50",
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  async function data<T>(response: Response, expected = 200): Promise<T> {
    const body = await response.json();
    assert.equal(response.status, expected, JSON.stringify(body));
    assert.equal(response.headers.get("cache-control"), "no-store");
    return body.data;
  }
  async function denied(response: Response, status: number, code?: string) {
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    if (code) assert.equal(body.error.code, code);
  }
  const requestReset = (email: string, headers?: Record<string, string>) =>
    call(requestPath, undefined, "POST", { email }, headers);
  const reset = (token: string, newPassword = "fixture-new-password") =>
    call(resetPath, undefined, "POST", { token, newPassword });

  for (const email of [
    "RECOVERY-KNOWN@example.invalid",
    "recovery-unknown@example.invalid",
    "recovery-failure@example.invalid",
  ]) {
    assert.deepEqual(await data(await requestReset(email)), { accepted: true });
  }
  await denied(await requestReset("invalid"), 422);
  await denied(
    await requestReset("recovery-known@example.invalid", {
      Origin: "https://untrusted.example.invalid",
    }),
    403,
  );
  await denied(
    await requestReset("recovery-known@example.invalid", {
      "x-test-ingress-ip": "invalid",
    }),
    503,
  );
  await denied(
    await call(requestPath, undefined, "POST", {
      email: "recovery-known@example.invalid",
      redirectTo: "https://untrusted.example.invalid",
    }),
    422,
  );
  await denied(await requestReset("x".repeat(65_536)), 413);
  for (const path of [
    "/api/auth/request-password-reset",
    "/api/auth/reset-password",
  ]) {
    assert.equal((await call(path, undefined, "POST", {})).status, 404);
  }
  assert.deepEqual(await data(await reset("synthetic-recovery-token")), {
    reset: true,
  });
  await denied(
    await reset("synthetic-recovery-token"),
    422,
    "VALIDATION_ERROR",
  );
  await denied(await reset("synthetic-invalid-token"), 422, "VALIDATION_ERROR");
  await denied(await reset("synthetic-outage-token"), 503, "INTERNAL_ERROR");
  await denied(await reset("test", "short"), 422);
  await denied(
    await call(resetPath, undefined, "POST", {
      newPassword: "fixture-new-password",
    }),
    422,
  );

  async function exhaust(bucket: string, subject: string, count: number) {
    const key = `${bucket}:${createHash("sha256").update(subject).digest("hex")}`;
    const windowStart = new Date(Math.floor(Date.now() / 600_000) * 600_000);
    await pool.query(
      "insert into registration_limits(key,window_start,count) values($1,$2,$3) on conflict(key) do update set window_start=excluded.window_start,count=excluded.count",
      [key, windowStart, count],
    );
  }
  await exhaust(
    "recovery:request:subject",
    "recovery-limited@example.invalid",
    5,
  );
  await denied(
    await requestReset("recovery-limited@example.invalid"),
    429,
    "RATE_LIMITED",
  );
  await exhaust("recovery:request:ip", "192.0.2.51", 30);
  await denied(
    await requestReset("recovery-known@example.invalid", {
      "x-test-ingress-ip": "192.0.2.51",
    }),
    429,
    "RATE_LIMITED",
  );
  await exhaust("recovery:reset:subject", "synthetic-limited-token", 10);
  await denied(await reset("synthetic-limited-token"), 429, "RATE_LIMITED");
  const resetPage = await call("/reset-password?token=synthetic-example-link");
  assert.equal(resetPage.status, 200);
  assert.equal(resetPage.headers.get("referrer-policy"), "no-referrer");
  assert.match(resetPage.headers.get("cache-control") ?? "", /no-store/);
  assert.equal((await call("/forgot-password")).status, 200);

  const team = await data<TeamSummary>(
    await call("/api/admin/teams", admin, "POST", {
      name: `Recovery Club ${randomUUID()}`,
      representativeId: oldRep,
    }),
    201,
  );
  const teamPath = `/api/admin/teams/${team.id}`;
  const representativePath = `${teamPath}/representative`;
  const approved = await data<TeamSummary>(
    await call(`${teamPath}/approval`, admin, "PATCH", {
      status: "APPROVED",
      version: team.version,
    }),
  );
  const roster = await data<TeamDetail>(
    await call("/api/teams/me/roster/constant", oldRep, "PUT", {
      members: [1, 2, 3, 4].map((number) => ({
        name: `Recovery constant ${number}`,
      })),
      version: approved.version,
    }),
  );
  // Seed synthetic history against the independent fixture team, including a
  // historical criterion score and day-one attendance. No real data is used.
  await pool.query(
    "insert into payments (team_id,evidence_key,status,reviewed_by,reviewed_at,reason) values ($1,$2,'REJECTED',$3,now(),'Fixture rejected payment')",
    [team.id, `fixture-recovery-evidence-${randomUUID()}`, admin],
  );
  const [member] = roster.rosters[0].constant;
  await pool.query(
    "insert into attendance (team_id,member_id,day,member_name,status,marked_by,marked_at) values($1,$2,1,$3,'PRESENT',$4,now())",
    [team.id, member.id, member.name, admin],
  );
  await pool.query(
    "insert into judge_assignments (team_id,judge_id,assigned_by) values ($1,'fixture-judge',$2)",
    [team.id, admin],
  );
  const evaluation = await pool.query<{ id: string; round_id: string }>(
    "insert into evaluations (judge_id,team_id,round_id) select 'fixture-judge',$1,id from rounds order by \"order\" limit 1 returning id,round_id",
    [team.id],
  );
  assert.equal(evaluation.rowCount, 1);
  await pool.query(
    "insert into criterion_scores (evaluation_id,criterion_id,round_id,score_hundredths,max_score_hundredths) select $1,id,round_id,0,max_score_hundredths from criteria where round_id=$2",
    [evaluation.rows[0].id, evaluation.rows[0].round_id],
  );
  async function history() {
    const records: Record<string, unknown[]> = {};
    for (const table of [
      "members",
      "roster",
      "payments",
      "attendance",
      "judge_assignments",
      "evaluations",
    ]) {
      records[table] = (
        await pool.query(
          `select * from ${table} where team_id=$1 order by to_jsonb(${table})::text`,
          [team.id],
        )
      ).rows;
      assert.ok(records[table].length, table);
    }
    records.criterion_scores = (
      await pool.query(
        "select * from criterion_scores where evaluation_id=$1 order by criterion_id",
        [evaluation.rows[0].id],
      )
    ).rows;
    assert.ok(records.criterion_scores.length);
    return records;
  }
  const historicalRows = await history();
  const before = await data<TeamDetail>(await call(teamPath, admin));
  const representative = await data<Representative>(
    await call(representativePath, admin),
  );
  assert.deepEqual(representative, {
    representativeId: oldRep,
    version: before.version,
  });
  const transfer = (
    representativeId: string,
    version = before.version,
    actor: string | undefined = admin,
  ) => call(representativePath, actor, "PATCH", { representativeId, version });
  await denied(await call(representativePath), 401);
  await denied(await call(representativePath, oldRep), 403);
  await denied(
    await call(representativePath, undefined, "PATCH", {
      representativeId: replacement,
      version: before.version,
    }),
    401,
  );
  await denied(await transfer(replacement, before.version, oldRep), 403);
  await denied(
    await transfer(replacement, before.version - 1),
    409,
    "VERSION_CONFLICT",
  );
  await denied(
    await transfer("fixture-nonexistent-identity"),
    404,
    "NOT_FOUND",
  );
  await denied(await transfer(oldRep), 409);
  await denied(await transfer(admin), 409);
  await denied(await transfer("fixture-rep-approved"), 409);
  await denied(await transfer("fixture-admin-created-rep"), 409);
  await data(
    await call("/api/admin/judges", admin, "POST", {
      userId: "fixture-recovery-staff",
    }),
    201,
  );
  await denied(await transfer("fixture-recovery-staff"), 409);
  await pool.query(
    "insert into app_users (id,role,is_active) values ('fixture-recovery-revoked','REP',false)",
  );
  await denied(await transfer("fixture-recovery-revoked"), 409);
  assert.deepEqual(
    await data(await call(representativePath, admin)),
    representative,
  );
  const race = await Promise.all([
    transfer(replacement),
    transfer(replacement),
  ]);
  assert.deepEqual(race.map((response) => response.status).sort(), [200, 409]);
  assert.deepEqual(
    await data(race.find((response) => response.status === 200)!),
    { representativeId: replacement, version: before.version + 1 },
  );
  await denied(
    race.find((response) => response.status === 409)!,
    409,
  );
  assert.deepEqual(await history(), historicalRows);
  const audit = await pool.query(
    `select actor_id, actor_role, resource, resource_id, "before", "after", transaction_id
       from audit_events
      where action = 'UPDATE'
        and ((resource = 'teams' and resource_id = $1 and "before"->>'representative_id' = $2 and "after"->>'representative_id' = $3)
          or (resource = 'app_users' and resource_id = $2 and "after"->>'is_active' = 'false'))`,
    [team.id, oldRep, replacement],
  );
  assert.equal(audit.rowCount, 2);
  assert.ok(
    audit.rows.every(
      (event) => event.actor_id === admin && event.actor_role === "ADMIN",
    ),
  );
  assert.equal(audit.rows[0].transaction_id, audit.rows[1].transaction_id);
  assert.deepEqual(await data(await call(representativePath, admin)), {
    representativeId: replacement,
    version: before.version + 1,
  });
  await denied(await call("/api/me", oldRep), 403);
  await denied(await call("/api/teams/me", oldRep), 403);
  await denied(
    await call("/api/registration", oldRep, "POST", {
      clubName: "Old representative cannot register",
      repName: "Former representative",
      email: "demo@example.invalid",
    }),
    403,
  );
  const target = await data<Me>(await call("/api/me", replacement));
  assert.equal(target.role, "REP");
  assert.equal(target.teamId, team.id);
  assert.equal(target.approvalStatus, "APPROVED");
  const after = await data<TeamDetail>(
    await call("/api/teams/me", replacement),
  );
  assert.deepEqual(after, {
    ...before,
    version: before.version + 1,
    rosters: before.rosters.map((day) => ({
      ...day,
      version: before.version + 1,
    })),
  });
}
