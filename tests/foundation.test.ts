import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import type { Me } from "../src/contracts/models";
import {
  actorFromAccount,
  dashboardPath,
  requireApprovedRepresentative,
  requireRole,
  requireTeamOwner,
} from "../src/server/auth/policy";
import { ApiError, errorResponse, jsonData } from "../src/server/http/errors";
import { assertMutationOrigin } from "../src/server/http/origin";
import { readJson, readQuery, validate } from "../src/server/http/validation";

const identity = {
  id: "fixture-user",
  name: "Demo User",
  email: "demo@example.invalid",
};
const admin: Me = { id: identity.id, name: identity.name, role: "ADMIN" };
const approved: Me = {
  id: identity.id,
  name: identity.name,
  role: "REP",
  teamId: "fixture-team",
  approvalStatus: "APPROVED",
};
const hasError = (status: number, code: string) => (error: unknown) =>
  error instanceof ApiError && error.status === status && error.code === code;

test("current account determines role, and unprovisioned/revoked accounts are denied", () => {
  assert.throws(
    () => actorFromAccount(identity, undefined),
    hasError(403, "FORBIDDEN"),
  );
  assert.throws(
    () =>
      actorFromAccount(identity, {
        role: "ADMIN",
        isActive: false,
        teamId: null,
        approvalStatus: null,
      }),
    hasError(403, "FORBIDDEN"),
  );
  assert.deepEqual(
    actorFromAccount(identity, {
      role: "ADMIN",
      isActive: true,
      teamId: "unrelated",
      approvalStatus: "APPROVED",
    }),
    admin,
  );
  assert.throws(
    () =>
      actorFromAccount(identity, {
        role: "REP",
        isActive: true,
        teamId: null,
        approvalStatus: null,
      }),
    hasError(403, "FORBIDDEN"),
  );
});

test("pending and rejected reps reach status only, approval enables their team", () => {
  for (const status of ["PENDING", "REJECTED"] as const) {
    const actor = actorFromAccount(identity, {
      role: "REP",
      isActive: true,
      teamId: "fixture-team",
      approvalStatus: status,
    });
    assert.equal(dashboardPath(actor), "/pending");
    assert.throws(
      () => requireApprovedRepresentative(actor),
      hasError(403, "APPROVAL_REQUIRED"),
    );
  }
  assert.equal(dashboardPath(approved), "/team");
  assert.equal(requireApprovedRepresentative(approved), "fixture-team");
});

test("role checks and team ownership reject cross-role/guessed IDs", () => {
  assert.equal(dashboardPath(admin), "/admin");
  assert.equal(dashboardPath({ ...admin, role: "JUDGE" }), "/judge");
  assert.doesNotThrow(() => requireRole(admin, "ADMIN"));
  assert.throws(
    () => requireRole(approved, "ADMIN"),
    hasError(403, "FORBIDDEN"),
  );
  assert.throws(
    () => requireRole({ ...admin, role: "JUDGE" }, "ADMIN"),
    hasError(403, "FORBIDDEN"),
  );
  assert.doesNotThrow(() => requireTeamOwner(approved, "fixture-team"));
  assert.throws(
    () => requireTeamOwner(approved, "other-team"),
    hasError(404, "NOT_FOUND"),
  );
});

test("strict input validation rejects extra privilege fields and malformed JSON", async () => {
  const schema = z.strictObject({ name: z.string().min(1) });
  assert.deepEqual(validate(schema, { name: "A" }), { name: "A" });
  assert.throws(
    () => validate(schema, { name: "A", role: "ADMIN" }),
    hasError(422, "VALIDATION_ERROR"),
  );
  await assert.rejects(
    readJson(
      new Request("http://localhost", {
        method: "POST",
        body: "{",
        headers: { "Content-Type": "application/json" },
      }),
      schema,
    ),
    hasError(400, "VALIDATION_ERROR"),
  );
  const body = JSON.stringify({ name: "A" });
  for (const type of [
    "text/plain",
    "application/jsonx",
    "application/x-www-form-urlencoded",
  ]) {
    await assert.rejects(
      readJson(
        new Request("http://localhost", {
          method: "POST",
          headers: { "Content-Type": type },
          body,
        }),
        schema,
      ),
      hasError(415, "VALIDATION_ERROR"),
    );
  }
  assert.deepEqual(
    await readJson(
      new Request("http://localhost", {
        method: "POST",
        headers: { "Content-Type": "Application/JSON; charset=utf-8" },
        body,
      }),
      schema,
    ),
    { name: "A" },
  );
});

test("documented query parameters must occur at most once", () => {
  assert.equal(
    readQuery(new Request("http://localhost?day=1"), "day").get("day"),
    "1",
  );
  for (const query of ["day=1&day=2", "day=1&unexpected=1", "day=1&%64ay=1"])
    assert.throws(
      () => readQuery(new Request(`http://localhost?${query}`), "day"),
      hasError(422, "VALIDATION_ERROR"),
    );
});

test("cookie mutation origin is checked without trusting Host", () => {
  const origin = "https://club.example";
  assert.doesNotThrow(() =>
    assertMutationOrigin(
      new Request(origin, { method: "POST", headers: { origin } }),
      origin,
    ),
  );
  for (const untrusted of [
    "https://other.example",
    "null",
    "https://club.example.evil.example",
  ]) {
    assert.throws(
      () =>
        assertMutationOrigin(
          new Request(origin, {
            method: "POST",
            headers: { origin: untrusted },
          }),
          origin,
        ),
      hasError(403, "FORBIDDEN"),
    );
  }
  assert.throws(
    () => assertMutationOrigin(new Request(origin, { method: "PUT" }), origin),
    hasError(403, "FORBIDDEN"),
  );
  assert.doesNotThrow(() => assertMutationOrigin(new Request(origin), origin));
  for (const method of ["PATCH", "DELETE"])
    assert.throws(
      () => assertMutationOrigin(new Request(origin, { method }), origin),
      hasError(403, "FORBIDDEN"),
    );
  for (const method of ["HEAD", "OPTIONS"])
    assert.doesNotThrow(() =>
      assertMutationOrigin(new Request(origin, { method }), origin),
    );
});

test("structured response is private and has a request ID", async () => {
  const response = errorResponse(
    new ApiError(401, "UNAUTHENTICATED", "Sign in to continue."),
  );
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.equal(body.error.code, "UNAUTHENTICATED");
  assert.match(body.error.requestId, /^[0-9a-f-]{36}$/);
  const success = jsonData(approved);
  assert.equal(success.headers.get("cache-control"), "no-store");
  assert.deepEqual(await success.json(), { data: approved });
});
