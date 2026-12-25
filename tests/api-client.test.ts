import assert from "node:assert/strict";
import test from "node:test";
import { api, apiResult, ClientApiError } from "../src/lib/api-client";
import { diagnostic } from "../src/server/http/diagnostics";

test("API client rejects malformed successful responses and validates critical GET data", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { code: "INTERNAL_ERROR" } }),
  );
  await assert.rejects(
    api("/api/me"),
    (error) =>
      error instanceof ClientApiError &&
      error.code === "INVALID_RESPONSE" &&
      error.status === 502,
  );
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ data: { role: "ADMIN" } }),
  );
  await assert.rejects(
    api("/api/me"),
    (error) =>
      error instanceof ClientApiError && error.code === "INVALID_RESPONSE",
  );
});

test("API client follows bounded collection pages and preserves explicit pagination metadata", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json(
      { data: [calls] },
      { headers: calls === 1 ? { "X-Next-Offset": "1" } : {} },
    );
  });
  assert.deepEqual(await api("/api/example"), [1, 2]);
  calls = 0;
  const result = await apiResult<number[]>("/api/example?limit=1");
  assert.deepEqual(result.data, [1]);
  assert.equal(result.nextOffset, 1);
  assert.equal(calls, 1);
});

test("API requests time out and expose an actionable failure", async (t) => {
  t.mock.method(AbortSignal, "timeout", () => {
    const controller = new AbortController();
    setTimeout(
      () =>
        controller.abort(new DOMException("Synthetic timeout", "TimeoutError")),
      5,
    );
    return controller.signal;
  });
  t.mock.method(
    globalThis,
    "fetch",
    async (_path: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener(
          "abort",
          () => reject(init.signal!.reason),
          { once: true },
        );
      }),
  );
  await assert.rejects(
    api("/api/me"),
    (error) =>
      error instanceof ClientApiError && error.code === "REQUEST_TIMEOUT",
  );
});

test("diagnostics retain safe codes without raw provider messages", () => {
  const error = new Error("synthetic-sensitive-message");
  error.stack =
    "Error: synthetic-sensitive-message\n at handler (/workspace/src/app/api/route.ts:10:5)\n at src/file.ts:1:2 synthetic-sensitive-message";
  const value = Object.assign(error, { code: "42501" });
  const output = JSON.stringify(diagnostic(value));
  assert.match(output, /42501/);
  assert.doesNotMatch(output, /synthetic-sensitive-message/);
});
