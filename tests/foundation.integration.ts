import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:https";
import { createServer as createObjectServer } from "node:http";
import { createServer as createPortServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { Pool } from "pg";
import { exerciseEventRoutes } from "./event.integration-cases";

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
]);

test(
  "Next routes enforce access, registration, rosters, event operations and scoring against PostgreSQL",
  { timeout: 120_000 },
  async () => {
    const databaseUrl = process.env.TEST_DATABASE_URL;
    assert.ok(
      databaseUrl &&
        ["localhost", "127.0.0.1", "[::1]"].includes(
          new URL(databaseUrl).hostname,
        ),
      "Set an isolated, migrated and seeded local TEST_DATABASE_URL.",
    );
    const pool = new Pool({ connectionString: databaseUrl });
    const directory = mkdtempSync(join(tmpdir(), "club-wars-auth-test-"));
    const certificate = join(directory, "cert.pem");
    const key = join(directory, "key.pem");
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
      { stdio: "ignore" },
    );

    // Only the identity provider is stubbed. The production Next route, provider SDK, and DB are real.
    const provider = createServer(
      { key: readFileSync(key), cert: readFileSync(certificate) },
      (request, response) => {
        const url = new URL(request.url!, "https://localhost");
        if (
          !url.pathname.endsWith("/get-session") ||
          url.searchParams.get("disableCookieCache") !== "true"
        ) {
          response
            .writeHead(400, { "Content-Type": "application/json" })
            .end(JSON.stringify({ message: "Unexpected auth request" }));
          return;
        }
        const id = request.headers.cookie?.match(
          /(?:^|;\s*)__Secure-neon-auth\.session_token=([^;]+)/,
        )?.[1];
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
        response
          .writeHead(200, { "Content-Type": "application/json" })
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
    try {
      await new Promise<void>((resolve) =>
        provider.listen(0, "127.0.0.1", resolve),
      );
      const providerPort = (provider.address() as AddressInfo).port;
      await new Promise<void>((resolve) =>
        objectServer.listen(0, "127.0.0.1", resolve),
      );
      const objectPort = (objectServer.address() as AddressInfo).port;
      const portProbe = createPortServer();
      await new Promise<void>((resolve) =>
        portProbe.listen(0, "127.0.0.1", resolve),
      );
      const port = (portProbe.address() as AddressInfo).port;
      await new Promise<void>((resolve, reject) =>
        portProbe.close((error) => (error ? reject(error) : resolve())),
      );

      const baseUrl = `http://127.0.0.1:${port}`;
      const appOrigin = `https://127.0.0.1:${port}`;
      app = spawn(
        process.execPath,
        [
          "node_modules/next/dist/bin/next",
          "start",
          "--hostname",
          "127.0.0.1",
          "--port",
          String(port),
        ],
        {
          env: {
            ...process.env,
            NODE_EXTRA_CA_CERTS: certificate,
            DATABASE_URL: databaseUrl,
            NEON_AUTH_BASE_URL: `https://127.0.0.1:${providerPort}/auth`,
            NEON_AUTH_COOKIE_SECRET:
              "synthetic-test-cookie-secret-not-for-production",
            APP_ORIGIN: appOrigin,
            AWS_REGION: "us-east-1",
            AWS_ENDPOINT_URL_S3: `http://127.0.0.1:${objectPort}`,
            AWS_ACCESS_KEY_ID: "synthetic-access-key",
            AWS_SECRET_ACCESS_KEY: "synthetic-secret",
            STORAGE_BUCKET: "fixture-private",
          },
          stdio: "ignore",
        },
      );

      for (let attempt = 0; attempt < 60; attempt++) {
        if (app.exitCode !== null)
          throw new Error("Next.js exited before starting.");
        if (
          await fetch(baseUrl)
            .then((result) => result.ok)
            .catch(() => false)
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
        const result = await request("/api/me", id);
        assert.equal(result.status, 200);
        const { data } = await result.json();
        assert.equal(data.role, "REP");
        assert.equal(data.approvalStatus, status);
        const denied = await request("/admin", id);
        assert.equal(denied.status, 307);
        assert.equal(denied.headers.get("location"), destination);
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
      await exerciseEventRoutes(baseUrl, appOrigin, objects);
    } finally {
      app?.kill();
      provider.close();
      objectServer.close();
      await pool.end();
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
