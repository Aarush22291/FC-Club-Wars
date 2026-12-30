import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:https";
import {
  createServer as createObjectServer,
  request as httpRequest,
} from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { expiredRateLimitsQuery } from "../src/db/rate-limit-maintenance";
import { assertRuntimePrivileges } from "../scripts/runtime-privileges";
import { exerciseStaffCompletion } from "./staff-completion.integration-cases";
import { exerciseEventRoutes } from "./event.integration-cases";
import { exerciseNotificationRoutes } from "./notification.integration-cases";
import { exerciseAuditRoutes } from "./audit.integration-cases";
import { exerciseRecoveryRoutes } from "./recovery.integration-cases";

const fixtureIds = new Set([
  "fixture-admin",
  "fixture-judge",
  "fixture-rep-approved",
  "fixture-rep-pending",
  "fixture-rep-rejected",
  "fixture-unprovisioned",
  "fixture-new-rep",
  "fixture-new-rep2",
  "fixture-other-judge",
  "fixture-admin-created-rep",
  "fixture-admin-created-judge",
  "fixture-notification-rep",
  "fixture-recovery-target",
  "fixture-recovery-other",
  "fixture-recovery-staff",
  "fixture-recovery-revoked",
  "fixture-delegated-staff",
  "fixture-staff-team-rep",
]);

test(
  "Next routes enforce access, registration, rosters, event operations and scoring against PostgreSQL",
  { timeout: 120_000 },
  async () => {
    const configuredUrl = process.env.TEST_DATABASE_URL;
    assert.ok(
      configuredUrl &&
        ["localhost", "127.0.0.1", "[::1]"].includes(
          new URL(configuredUrl).hostname,
        ),
      "Set an isolated, migrated and seeded local TEST_DATABASE_URL.",
    );
    // Each run owns its own randomly named scratch database and runtime role.
    const suffix = randomBytes(6).toString("hex");
    const databaseName = `cw_test_${suffix}`;
    const runtimeRole = `cw_runtime_${suffix}`;
    const runtimePassword = randomBytes(18).toString("hex");
    const ownerPool = new Pool({ connectionString: configuredUrl });
    const isolatedUrl = new URL(configuredUrl);
    isolatedUrl.pathname = "/" + databaseName;
    const databaseUrl = isolatedUrl.toString();
    const runtimeUrl = new URL(databaseUrl);
    runtimeUrl.username = runtimeRole;
    runtimeUrl.password = runtimePassword;
    const pool = new Pool({ connectionString: databaseUrl });
    let databaseCreated = false;
    let roleCreated = false;
    const directory = mkdtempSync(join(tmpdir(), "club-wars-auth-test-"));
    const certificate = join(directory, "cert.pem");
    const key = join(directory, "key.pem");
    try {
      execFileSync(
        "openssl",
        [
          "req",
          "-x509",
          "-newkey",
          "rsa:2048",
          "-nodes",
          "-keyout",
          key,
          "-out",
          certificate,
          "-days",
          "1",
          "-subj",
          "/CN=localhost",
          "-addext",
          "subjectAltName=IP:127.0.0.1",
        ],
        { stdio: "pipe" },
      );
    } catch {
      rmSync(directory, { recursive: true, force: true });
      await pool.end();
      await ownerPool.end();
      throw new Error(
        "OpenSSL with -addext support is required for the isolated HTTPS fixture.",
      );
    }

    // Only the identity provider is stubbed. The production Next route, provider SDK, and DB are real.
    let signupRequests = 0;
    let authProxyRequests = 0;
    let sessionRequests = 0;
    let freshSessionRequests = 0;
    let recoveryRedirectOrigin = "";
    const consumedResetTokens = new Set<string>();
    const recoveryRequestEmails = new Set<string>();
    let invalidRecoveryRedirects = 0;
    const provider = createServer(
      { key: readFileSync(key), cert: readFileSync(certificate) },
      async (request, response) => {
        const url = new URL(request.url!, "https://localhost");
        if (url.pathname.endsWith("/request-password-reset")) {
          const chunks: Buffer[] = [];
          for await (const chunk of request) chunks.push(Buffer.from(chunk));
          const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          recoveryRequestEmails.add(input.email);
          if (input.redirectTo !== `${recoveryRedirectOrigin}/reset-password`) {
            invalidRecoveryRedirects++;
            response.writeHead(400, { "Content-Type": "application/json" }).end(
              JSON.stringify({
                code: "INVALID_REDIRECT",
                message: "Unexpected recovery redirect",
              }),
            );
            return;
          }
          const status =
            input.email === "recovery-failure@example.invalid"
              ? 503
              : input.email === "recovery-unknown@example.invalid"
                ? 404
                : 200;
          response
            .writeHead(status, { "Content-Type": "application/json" })
            .end(
              JSON.stringify(
                status === 200
                  ? { status: true, message: "Check your email" }
                  : {
                      code: "PROVIDER_FAILURE",
                      message: "Synthetic recovery response",
                    },
              ),
            );
          return;
        }
        if (url.pathname.endsWith("/reset-password")) {
          const chunks: Buffer[] = [];
          for await (const chunk of request) chunks.push(Buffer.from(chunk));
          const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const valid =
            ["synthetic-recovery-token", "synthetic-browser-token"].includes(
              input.token,
            ) &&
            !consumedResetTokens.has(input.token) &&
            typeof input.newPassword === "string" &&
            input.newPassword.length >= 8;
          if (valid) consumedResetTokens.add(input.token);
          const status =
            input.token === "synthetic-outage-token" ? 503 : valid ? 200 : 400;
          response
            .writeHead(status, { "Content-Type": "application/json" })
            .end(
              JSON.stringify(
                status === 200
                  ? { status: true }
                  : {
                      code:
                        status === 503 ? "PROVIDER_FAILURE" : "INVALID_TOKEN",
                      message: "Synthetic recovery response",
                    },
              ),
            );
          return;
        }
        if (url.pathname.endsWith("/sign-up/email")) {
          signupRequests++;
          const chunks: Buffer[] = [];
          for await (const chunk of request) chunks.push(Buffer.from(chunk));
          const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const status = input.email.startsWith("outage")
            ? 503
            : input.email.startsWith("provider-limit")
              ? 429
              : 400;
          response
            .writeHead(status, { "Content-Type": "application/json" })
            .end(
              JSON.stringify({
                code: status === 400 ? "INVALID_PASSWORD" : "PROVIDER_FAILURE",
                message: "Synthetic upstream failure",
              }),
            );
          return;
        }
        if (
          url.pathname.endsWith("/sign-in/email") ||
          url.pathname.endsWith("/sign-out")
        ) {
          authProxyRequests++;
          let cookie: string | undefined;
          if (url.pathname.endsWith("/sign-in/email")) {
            const chunks: Buffer[] = [];
            for await (const chunk of request) chunks.push(Buffer.from(chunk));
            const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (
              input.email === "sdk-rep@example.invalid" &&
              input.password === "fixture-password"
            ) {
              cookie =
                "__Secure-neon-auth.session_token=fixture-new-rep; Path=/; Secure; HttpOnly";
            }
          } else {
            cookie =
              "__Secure-neon-auth.session_token=; Path=/; Max-Age=0; Secure; HttpOnly";
          }
          response
            .writeHead(200, {
              "Content-Type": "application/json",
              "set-auth-jwt": "synthetic-jwt",
              "set-auth-token": "synthetic-token",
              "x-neon-ret-request-id": "fixture-request",
              ...(cookie ? { "Set-Cookie": cookie } : {}),
            })
            .end(JSON.stringify({ success: true }));
          return;
        }
        if (!url.pathname.endsWith("/get-session")) {
          response
            .writeHead(400, { "Content-Type": "application/json" })
            .end(JSON.stringify({ message: "Unexpected auth request" }));
          return;
        }
        sessionRequests++;
        if (url.searchParams.get("disableCookieCache") === "true")
          freshSessionRequests++;
        const id = request.headers.cookie?.match(
          /(?:^|;\s*)__Secure-neon-auth\.session_token=([^;]+)/,
        )?.[1];
        if (id === "fixture-provider-outage") {
          response
            .writeHead(503, { "Content-Type": "application/json" })
            .end(JSON.stringify({ message: "Synthetic provider outage" }));
          return;
        }
        const result =
          id && fixtureIds.has(id)
            ? {
                user: {
                  id,
                  name: "Demo User",
                  email: "demo@example.invalid",
                  emailVerified: true,
                  role: "admin",
                },
                session: {
                  id: "fixture-session",
                  userId: id,
                  expiresAt: new Date(Date.now() + 60_000).toISOString(),
                },
              }
            : null;
        // Simulate a provider that renews/clears the session cookie on read.
        response
          .writeHead(200, {
            "Content-Type": "application/json",
            "Set-Cookie": `__Secure-neon-auth.session_token=${result ? id : ""}; Path=/; Secure; HttpOnly`,
          })
          .end(JSON.stringify(result));
      },
    );
    const objects = new Map<string, Buffer>();
    const objectServer = createObjectServer(async (request, response) => {
      const path = new URL(request.url!, "http://localhost").pathname;
      if (request.method === "PUT") {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(Buffer.from(chunk));
        objects.set(path, Buffer.concat(chunks));
        response.writeHead(200).end();
      } else if (request.method === "DELETE") {
        objects.delete(path);
        response.writeHead(204).end();
      } else if (request.method === "GET" && objects.has(path)) {
        response
          .writeHead(200, {
            "Content-Type": "image/webp",
            "Content-Length": objects.get(path)!.length,
          })
          .end(objects.get(path));
      } else response.writeHead(404).end();
    });
    let app: ReturnType<typeof spawn> | undefined;
    let browserProxy: ReturnType<typeof createServer> | undefined;
    let appLogs = "";
    try {
      await ownerPool.query(`create database "${databaseName}"`);
      databaseCreated = true;
      const env = {
        ...process.env,
        TEST_DATABASE_URL: databaseUrl,
        DATABASE_URL_UNPOOLED: databaseUrl,
      };
      execFileSync("pnpm", ["db:migrate"], { env, stdio: "ignore" });
      execFileSync("pnpm", ["db:seed"], { env, stdio: "ignore" });
      // Local-only mock of the managed identity projection used for admin account provisioning.
      await pool.query(
        `CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY, name text, email text);`,
      );
      for (const id of fixtureIds)
        await pool.query(
          'INSERT INTO neon_auth."user" (id, name, email) VALUES ($1, $2, $3)',
          [id, "Synthetic Identity", "demo@example.invalid"],
        );
      await pool.query(
        "INSERT INTO app_users (id, role) VALUES ('fixture-other-judge', 'JUDGE') ON CONFLICT DO NOTHING",
      );
      await ownerPool.query(
        `create role "${runtimeRole}" login password '${runtimePassword}'`,
      );
      roleCreated = true;
      execFileSync(
        "psql",
        [
          databaseUrl,
          "--set",
          `runtime_role=${runtimeRole}`,
          "--file",
          "scripts/grant-runtime-role.sql",
        ],
        { stdio: "ignore" },
      );
      const restricted = new Pool({
        connectionString: runtimeUrl.toString(),
        max: 1,
      });
      try {
        await assertRuntimePrivileges(restricted);
        await restricted.query(
          "insert into registration_limits (key,window_start,count) values ('expired-fixture',now()-interval '2 days',1),('active-fixture',now(),1)",
        );
        await drizzle({ client: restricted }).execute(
          expiredRateLimitsQuery(10),
        );
        assert.deepEqual(
          (
            await restricted.query(
              "select key from registration_limits where key in ('expired-fixture','active-fixture')",
            )
          ).rows,
          [{ key: "active-fixture" }],
        );

        await assert.rejects(
          restricted.query(
            "insert into app_users(id,role) values ('forbidden-fixture','ADMIN')",
          ),
          { code: "42501" },
        );
      } finally {
        await restricted.end();
      }
      await new Promise<void>((resolve) =>
        provider.listen(0, "127.0.0.1", resolve),
      );
      const providerPort = (provider.address() as AddressInfo).port;
      await new Promise<void>((resolve) =>
        objectServer.listen(0, "127.0.0.1", resolve),
      );
      const objectPort = (objectServer.address() as AddressInfo).port;
      let baseUrl = "";
      // The OS chooses ports for both listeners; no probe-and-release race.
      browserProxy = createServer(
        { key: readFileSync(key), cert: readFileSync(certificate) },
        (incoming, outgoing) => {
          if (!baseUrl) {
            outgoing.writeHead(503).end();
            return;
          }
          const upstream = httpRequest(
            `${baseUrl}${incoming.url}`,
            {
              method: incoming.method,
              headers: { ...incoming.headers, "x-forwarded-proto": "https" },
            },
            (response) => {
              outgoing.writeHead(response.statusCode ?? 502, response.headers);
              response.pipe(outgoing);
            },
          );
          upstream.on("error", () => {
            if (!outgoing.headersSent) outgoing.writeHead(502);
            outgoing.end();
          });
          incoming.pipe(upstream);
        },
      );
      await new Promise<void>((resolve) =>
        browserProxy!.listen(0, "127.0.0.1", resolve),
      );
      const appOrigin = `https://127.0.0.1:${(browserProxy.address() as AddressInfo).port}`;
      recoveryRedirectOrigin = appOrigin;
      app = spawn(
        process.execPath,
        [
          "node_modules/next/dist/bin/next",
          "start",
          "--hostname",
          "127.0.0.1",
          "--port",
          "0",
        ],
        {
          env: {
            ...process.env,
            NODE_EXTRA_CA_CERTS: certificate,
            DATABASE_URL: runtimeUrl.toString(),
            NEON_AUTH_BASE_URL: `https://127.0.0.1:${providerPort}/auth`,
            NEON_AUTH_COOKIE_SECRET:
              "synthetic-test-cookie-secret-not-for-production",
            APP_ORIGIN: appOrigin,
            AWS_REGION: "us-east-1",
            AWS_ENDPOINT_URL_S3: `http://127.0.0.1:${objectPort}`,
            AWS_ACCESS_KEY_ID: "synthetic-access-key",
            AWS_SECRET_ACCESS_KEY: "synthetic-secret",
            STORAGE_BUCKET: "fixture-private",
            REGISTRATION_CLIENT_IP_HEADER: "x-test-ingress-ip",
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      const capture = (chunk: Buffer) => {
        appLogs = (appLogs + chunk.toString()).slice(-12_000);
        const address = appLogs.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
        if (!baseUrl && address) baseUrl = address;
      };
      app.stdout?.on("data", capture);
      app.stderr?.on("data", capture);

      for (let attempt = 0; attempt < 60; attempt++) {
        if (app.exitCode !== null)
          throw new Error("Next.js exited before starting.");
        if (
          baseUrl &&
          (await fetch(baseUrl, { signal: AbortSignal.timeout(1_000) })
            .then((result) => result.ok)
            .catch(() => false))
        )
          break;
        if (attempt === 59) throw new Error("Next.js did not start.");
        await delay(250);
      }

      const request = (path: string, id?: string) =>
        fetch(`${baseUrl}${path}`, {
          redirect: "manual",
          headers: id
            ? { Cookie: `__Secure-neon-auth.session_token=${id}` }
            : {},
        });

      const beforeMissing = sessionRequests;
      const home = await request("/", "fixture-rep-approved");
      assert.equal(home.status, 200);
      assert.match(await home.text(), /Open dashboard/);
      assert.equal(
        sessionRequests,
        beforeMissing,
        "Landing navigation must not depend on upstream availability.",
      );
      const missing = await request("/api/me");
      assert.equal(missing.status, 401);
      assert.equal(
        sessionRequests,
        beforeMissing,
        "Missing session cookie must avoid upstream lookup.",
      );
      const upstreamFailure = await request(
        "/api/me",
        "fixture-provider-outage",
      );
      assert.equal(upstreamFailure.status, 500);
      assert.equal((await upstreamFailure.json()).error.code, "INTERNAL_ERROR");
      for (const id of [undefined, "expired-fixture-session"]) {
        const result = await request("/api/me", id);
        assert.equal(result.status, 401);
        assert.equal((await result.json()).error.code, "UNAUTHENTICATED");
        assert.equal(result.headers.get("cache-control"), "no-store");
      }
      const unprovisioned = await request("/api/me", "fixture-unprovisioned");
      assert.equal(unprovisioned.status, 403);

      for (const [id, status, destination] of [
        ["fixture-rep-pending", "PENDING", "/pending"],
        ["fixture-rep-rejected", "REJECTED", "/pending"],
        ["fixture-rep-approved", "APPROVED", "/team"],
      ]) {
        const before = freshSessionRequests;
        const result = await request("/api/me", id);
        assert.equal(result.status, 200);
        assert.ok(
          freshSessionRequests > before,
          "Application actor lookup must bypass the provider cache.",
        );
        const { data } = await result.json();
        assert.equal(data.role, "REP");
        assert.equal(data.approvalStatus, status);
        const beforePage = freshSessionRequests;
        const denied = await request("/admin", id);
        assert.equal(denied.status, 307);
        assert.equal(denied.headers.get("location"), destination);
        assert.ok(
          freshSessionRequests > beforePage,
          "Page guard must bypass the provider cache.",
        );
      }

      for (const [id, role] of [
        ["fixture-admin", "ADMIN"],
        ["fixture-judge", "JUDGE"],
      ]) {
        const result = await request("/api/me", id);
        assert.equal((await result.json()).data.role, role);
      }
      assert.equal((await request("/admin", "fixture-admin")).status, 200);
      assert.equal(
        (await request("/admin", "fixture-judge")).headers.get("location"),
        "/judge",
      );
      assert.equal((await request("/team")).headers.get("location"), "/login");

      const crossOrigin = await fetch(`${baseUrl}/api/auth/sign-out`, {
        method: "POST",
        headers: { Origin: "https://attacker.example" },
      });
      assert.equal(crossOrigin.status, 403);

      // Public proxy permits only the SDK operations used by the app.
      const authPost = (path: string, body: unknown) =>
        fetch(`${baseUrl}/api/auth/${path}`, {
          method: "POST",
          headers: { Origin: appOrigin, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      assert.equal(
        (await authPost("sign-up/email", { email: "blocked@example.invalid" }))
          .status,
        404,
      );
      assert.equal((await authPost("admin/create-user", {})).status, 404);
      assert.equal(signupRequests, 0);
      const signedIn = await authPost("sign-in/email", {
        email: "demo@example.invalid",
        password: "fixture-password",
      });
      assert.equal(signedIn.status, 200);
      for (const header of [
        "set-auth-jwt",
        "set-auth-token",
        "x-neon-ret-request-id",
      ])
        assert.equal(signedIn.headers.get(header), null);
      assert.equal(authProxyRequests, 1);
      assert.equal(
        (await authPost("sign-in/email", { padding: "x".repeat(65_536) }))
          .status,
        413,
      );
      const chunked = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(40_000));
          controller.enqueue(new Uint8Array(40_000));
          controller.close();
        },
      });
      const chunkedRequest: RequestInit & { duplex: "half" } = {
        method: "POST",
        headers: { Origin: appOrigin, "Content-Type": "application/json" },
        body: chunked,
        duplex: "half",
      };
      assert.equal(
        (await fetch(`${baseUrl}/api/auth/sign-in/email`, chunkedRequest))
          .status,
        413,
      );
      assert.equal(authProxyRequests, 1);

      // The old global and email buckets cannot block signed-in recovery.
      const windowStart = new Date(Math.floor(Date.now() / 600_000) * 600_000);
      await pool.query(
        "INSERT INTO registration_limits(key, window_start, count) VALUES ($1,$2,999),($3,$2,999)",
        [
          "global",
          windowStart,
          createHash("sha256").update("demo@example.invalid").digest("hex"),
        ],
      );
      const register = (
        email: string,
        ip = "192.0.2.1",
        password: string | undefined = "fixture-password",
      ) =>
        fetch(`${baseUrl}/api/registration`, {
          method: "POST",
          headers: {
            Origin: appOrigin,
            "Content-Type": "application/json",
            "x-test-ingress-ip": ip,
          },
          body: JSON.stringify({
            clubName: "Synthetic limit test",
            repName: "Example",
            email,
            ...(password ? { password } : {}),
          }),
        });
      const getError = async (
        response: Response,
        status: number,
        code: string,
      ) => {
        assert.equal(response.status, status);
        assert.equal((await response.json()).error.code, code);
      };
      await getError(
        await register("outage@example.invalid"),
        503,
        "INTERNAL_ERROR",
      );
      await getError(
        await register("provider-limit@example.invalid"),
        429,
        "RATE_LIMITED",
      );
      await getError(
        await register("weak@example.invalid"),
        422,
        "VALIDATION_ERROR",
      );
      await getError(
        await register("weak@example.invalid", "192.0.2.1", ""),
        422,
        "VALIDATION_ERROR",
      );
      assert.equal(signupRequests, 3);
      const ipHash = createHash("sha256").update("192.0.2.10").digest("hex");
      await pool.query(
        "INSERT INTO registration_limits(key, window_start, count) VALUES ($1,$2,30)",
        [`ip:${ipHash}`, windowStart],
      );
      await getError(
        await register("unused@example.invalid", "192.0.2.10"),
        429,
        "RATE_LIMITED",
      );
      assert.equal(signupRequests, 3);
      await getError(
        await register("demo@example.invalid"),
        429,
        "RATE_LIMITED",
      );
      assert.equal(signupRequests, 3);
      await getError(
        await register("missing-ip@example.invalid", "not-an-address"),
        503,
        "INTERNAL_ERROR",
      );
      assert.equal(signupRequests, 3);
      // Integration exercise below registers this signed-in rep despite those buckets.

      // A still-valid provider session loses app access immediately when its DB role is revoked.
      await pool.query("UPDATE app_users SET is_active = false WHERE id = $1", [
        "fixture-judge",
      ]);
      try {
        assert.equal((await request("/api/me", "fixture-judge")).status, 403);
      } finally {
        await pool.query(
          "UPDATE app_users SET is_active = true WHERE id = $1",
          ["fixture-judge"],
        );
      }
      await exerciseEventRoutes(baseUrl, appOrigin, objects, pool);
      await exerciseNotificationRoutes(baseUrl, appOrigin, pool);
      await exerciseAuditRoutes(baseUrl, pool, runtimeUrl.toString());
      await exerciseRecoveryRoutes(baseUrl, appOrigin, pool);
      await exerciseStaffCompletion(baseUrl, appOrigin, pool);
      assert.equal(
        invalidRecoveryRedirects,
        0,
        "Recovery redirects must use only the configured origin.",
      );
      assert.ok(recoveryRequestEmails.has("recovery-known@example.invalid"));
      assert.ok(recoveryRequestEmails.has("recovery-unknown@example.invalid"));
      assert.ok(consumedResetTokens.has("synthetic-recovery-token"));
    } catch (error) {
      console.error("Isolated Next.js logs on failure:\n" + appLogs);
      throw error;
    } finally {
      if (app && app.exitCode === null && app.signalCode === null) {
        const exited = once(app, "exit");
        app.kill();
        const timer = setTimeout(() => app?.kill("SIGKILL"), 5_000);
        try {
          await exited;
        } finally {
          clearTimeout(timer);
        }
      }
      for (const server of [browserProxy, provider, objectServer]) {
        if (!server?.listening) continue;
        const closed = once(server, "close");
        server.close();
        server.closeAllConnections();
        await closed;
      }
      try {
        await pool.end();
        if (databaseCreated) {
          // PostgreSQL may still be releasing the server's closed sockets.
          // Avoid force-terminating connections while test cleanup is in progress.
          for (let attempt = 0; ; attempt++) {
            try {
              await ownerPool.query(`drop database "${databaseName}"`);
              break;
            } catch (error) {
              if (
                (error as { code?: string }).code !== "55006" ||
                attempt === 9
              )
                throw error;
              await delay(100);
            }
          }
        }
        if (roleCreated) await ownerPool.query(`drop role "${runtimeRole}"`);
      } finally {
        await ownerPool.end();
        rmSync(directory, { recursive: true, force: true });
      }
    }
  },
);
