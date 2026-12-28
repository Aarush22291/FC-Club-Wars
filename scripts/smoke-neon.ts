import { loadEnvConfig } from "@next/env";
import { createAuthServer } from "@neon/auth/server";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import sharp from "sharp";
import type {
  DayRoster,
  Evaluation,
  LeaderboardEntry,
  Round,
  TeamDetail,
} from "../src/contracts/models";

loadEnvConfig(process.cwd());

const origin = process.env.APP_ORIGIN!;
const runId = randomBytes(5).toString("hex");

class Session {
  cookies = new Map<string, string>();

  async call(
    path: string,
    method = "GET",
    body?: unknown,
    headers?: Record<string, string>,
  ) {
    const cookie = [...this.cookies]
      .map(([key, value]) => `${key}=${value}`)
      .join("; ");
    const response = await fetch(`${origin}${path}`, {
      method,
      redirect: "manual",
      headers: {
        Origin: origin,
        ...headers,
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body !== undefined && !(body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
      },
      body:
        body instanceof FormData
          ? body
          : body === undefined
            ? undefined
            : JSON.stringify(body),
    });
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";", 1)[0];
      const index = pair.indexOf("=");
      if (index < 0) continue;
      const key = pair.slice(0, index),
        value = pair.slice(index + 1);
      if (!value || /max-age=0/i.test(header)) this.cookies.delete(key);
      else this.cookies.set(key, value);
    }
    return response;
  }
  async collection<T>(path: string): Promise<T[]> {
    const rows: T[] = [];
    const url = new URL(path, origin);
    let offset: string | null = null;
    do {
      if (offset) url.searchParams.set("offset", offset);
      const response = await this.call(url.pathname + url.search);
      rows.push(...(await data<T[]>(response)));
      offset = response.headers.get("x-next-offset");
    } while (offset);
    return rows;
  }
}

async function body<T>(response: Response, status = 200): Promise<T> {
  if (response.status !== status) {
    const error = await response.json().catch(() => null);
    throw new Error(
      `Expected HTTP ${status}, got ${response.status} (${error?.error?.code ?? error?.code ?? "provider error"}).`,
    );
  }
  return response.json() as Promise<T>;
}

async function data<T>(response: Response, status = 200): Promise<T> {
  return (await body<{ data: T }>(response, status)).data;
}

const credentials = (role: string) => ({
  email: `clubwars-smoke-${role}-${runId}@example.invalid`,
  password: `Qa9!${randomBytes(18).toString("hex")}`,
  name: `Synthetic ${role}`,
});

// Staff signup is an operator-only smoke action, not a public app route.
async function createStaffIdentity(
  session: Session,
  account: ReturnType<typeof credentials>,
) {
  const provider = createAuthServer({
    baseUrl: process.env.NEON_AUTH_BASE_URL!,
    cookieSecret: process.env.NEON_AUTH_COOKIE_SECRET!,
    log: { debug() {}, info() {}, warn() {}, error() {} },
    context: () => ({
      getCookies: () => "",
      setCookie: () => {},
      getHeader: () => null,
      getOrigin: () => origin,
      getFramework: () => "nextjs",
    }),
  });
  const { data: identity, error } = await provider.signUp.email(account);
  assert.ok(
    !error && identity?.user?.id,
    "Synthetic staff identity creation failed.",
  );
  await body(
    await session.call("/api/auth/sign-in/email", "POST", {
      email: account.email,
      password: account.password,
    }),
  );
  return identity.user;
}

async function main() {
  if (
    process.env.NEON_BRANCH !== "development" ||
    !origin ||
    !["localhost", "127.0.0.1"].includes(new URL(origin).hostname)
  ) {
    throw new Error(
      "This smoke creates synthetic identities and records. Target only a local app linked to a Neon development branch.",
    );
  }
  const rep = new Session(),
    admin = new Session(),
    judge = new Session(),
    anon = new Session();
  const repCredentials = credentials("rep"),
    adminCredentials = credentials("admin"),
    judgeCredentials = credentials("judge");
  let adminReady = false;
  let activeRoundId: string | undefined;
  let publishedBySmoke = false;
  let failed = false;
  try {
    assert.equal((await anon.call("/api/me")).status, 401);
    assert.equal((await anon.call("/api/leaderboard")).status, 403);
    const registration = {
      clubName: `Synthetic Club ${runId}`,
      repName: repCredentials.name,
      email: repCredentials.email,
      password: repCredentials.password,
    };
    const team = await data<{ teamId: string; approvalStatus: string }>(
      await rep.call("/api/registration", "POST", registration),
      201,
    );
    assert.equal(team.approvalStatus, "PENDING");
    assert.equal(
      (await data<{ role: string }>(await rep.call("/api/me"))).role,
      "REP",
    );
    assert.equal((await rep.call("/api/teams/me")).status, 403);
    console.log("Live registration and pending access passed.");

    const oldSession = new Session();
    oldSession.cookies = new Map(rep.cookies);
    await body(await rep.call("/api/auth/sign-out", "POST", {}));
    assert.equal((await oldSession.call("/api/me")).status, 401);
    await body(
      await rep.call("/api/auth/sign-in/email", "POST", {
        email: repCredentials.email,
        password: repCredentials.password,
      }),
    );
    assert.equal((await rep.call("/api/me")).status, 200);
    console.log("Live sign-in, sign-out and revoked session passed.");

    const adminUser = await createStaffIdentity(admin, adminCredentials);
    const provision = spawnSync(
      process.execPath,
      ["--import", "tsx", "scripts/provision.ts", adminUser.id, "ADMIN"],
      { cwd: process.cwd(), stdio: "ignore" },
    );
    assert.equal(provision.status, 0, "Admin provision failed.");
    adminReady = true;
    assert.ok(
      !(await admin.collection<Round>("/api/admin/rounds")).some(
        (round) => round.isActive,
      ),
      "Finish the current round before smoke rehearsal.",
    );
    const judgeUser = await createStaffIdentity(judge, judgeCredentials);
    await data(
      await admin.call("/api/admin/judges", "POST", { userId: judgeUser.id }),
      201,
    );
    assert.equal((await admin.call("/api/admin/judges")).status, 200);
    await data(
      await admin.call(`/api/admin/teams/${team.teamId}/approval`, "PATCH", {
        status: "APPROVED",
        version: 1,
      }),
    );
    let detail = await data<TeamDetail>(await rep.call("/api/teams/me"));
    detail = await data<TeamDetail>(
      await rep.call("/api/teams/me/roster/constant", "PUT", {
        members: [1, 2, 3, 4].map((index) => ({
          name: `Synthetic Member ${index}`,
        })),
        version: detail.version,
      }),
    );
    const roster = await data<DayRoster>(
      await rep.call("/api/teams/me/roster/variable", "POST", {
        day: 1,
        member: { name: "Synthetic Variable" },
        version: detail.version,
      }),
      201,
    );
    assert.equal(roster.count, 5);
    console.log("Live admin/judge provisioning, approval and roster passed.");

    const image = await sharp({
      create: { width: 6, height: 6, channels: 3, background: "green" },
    })
      .png()
      .toBuffer();
    const upload = () => {
      const form = new FormData();
      form.set(
        "file",
        new Blob([Buffer.from(image)], { type: "image/png" }),
        "synthetic.png",
      );
      return form;
    };
    const logo = await data<{ logoUrl: string }>(
      await rep.call("/api/teams/me/logo", "POST", upload()),
    );
    assert.equal((await rep.call(logo.logoUrl)).status, 200);
    assert.equal((await anon.call(logo.logoUrl)).status, 404);
    const payment = await data<{ paymentId: string }>(
      await rep.call("/api/teams/me/payment", "POST", upload()),
      201,
    );
    const evidence = `/api/admin/payments/${payment.paymentId}/evidence`;
    assert.equal((await rep.call(evidence)).status, 403);
    const proof = await admin.call(evidence);
    assert.equal(proof.status, 200);
    assert.equal(proof.headers.get("content-type"), "image/webp");
    await data(
      await admin.call(`/api/admin/payments/${payment.paymentId}`, "PATCH", {
        status: "VERIFIED",
        version: 1,
      }),
    );
    console.log(
      "Live private object storage, payment review and evidence access passed.",
    );

    const roundsBefore = await admin.collection<Round>("/api/admin/rounds");
    assert.ok(
      !roundsBefore.some((round) => round.isActive),
      "Finish the current round before smoke rehearsal.",
    );
    const order = Math.max(0, ...roundsBefore.map((round) => round.order)) + 1;
    const round = await data<Round>(
      await admin.call("/api/admin/rounds", "POST", {
        name: `Synthetic Round ${runId}`,
        order,
        criteria: [{ name: "Synthetic Criterion", maxScore: 10 }],
      }),
      201,
    );
    activeRoundId = round.id;
    await data(
      await admin.call(`/api/admin/rounds/${round.id}/activate`, "POST", {
        version: round.version,
        expectedActive: null,
      }),
    );
    const assignmentResponse = await admin.call("/api/admin/judge-assignments");
    const assignmentTag = assignmentResponse.headers.get("etag");
    assert.ok(assignmentTag);
    const existingAssignments =
      await data<{ judgeId: string; teamId: string }[]>(assignmentResponse);
    await data(
      await admin.call(
        "/api/admin/judge-assignments",
        "PUT",
        {
          assignments: [
            ...existingAssignments,
            { judgeId: judgeUser.id, teamId: team.teamId },
          ],
        },
        { "If-Match": assignmentTag },
      ),
    );
    const evaluationPath = `/api/judge/evaluations/${team.teamId}/${round.id}`;
    const evaluation = await data<Evaluation>(
      await judge.call(evaluationPath, "PUT", {
        scores: [{ criterionId: round.criteria[0].id, score: 8 }],
      }),
    );
    const edited = await data<Evaluation>(
      await judge.call(evaluationPath, "PUT", {
        scores: [{ criterionId: round.criteria[0].id, score: 10 }],
        version: evaluation.version,
      }),
    );
    assert.equal(edited.id, evaluation.id);
    assert.equal(edited.version, 2);
    publishedBySmoke = true;
    await data(
      await admin.call("/api/admin/settings/leaderboard", "PATCH", {
        public: true,
      }),
    );
    const board = await data<{ entries: LeaderboardEntry[] }>(
      await anon.call("/api/leaderboard"),
    );
    assert.equal(
      board.entries.find((entry) => entry.name === registration.clubName)
        ?.score,
      Number((1000 / (roundsBefore.length + 1)).toFixed(2)),
    );
    assert.equal((await anon.call(logo.logoUrl)).status, 200);
    console.log(
      "Live assignment, scoring edits and published leaderboard passed.",
    );
    if (
      process.env.SMOKE_BROWSER === "1" ||
      process.argv.includes("--browser")
    ) {
      const { smokeUi } = await import("./smoke-ui");
      await smokeUi({
        origin,
        rep: repCredentials,
        admin: adminCredentials,
        judge: judgeCredentials,
        clubName: registration.clubName,
        teamId: team.teamId,
        roundCount: roundsBefore.length + 1,
      });
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    const cleanupErrors: unknown[] = [];
    if (adminReady && activeRoundId) {
      try {
        if (publishedBySmoke)
          await data(
            await admin.call("/api/admin/settings/leaderboard", "PATCH", {
              public: false,
            }),
          );
        if (publishedBySmoke)
          assert.equal((await anon.call("/api/leaderboard")).status, 403);
      } catch (error) {
        cleanupErrors.push(error);
        console.error("Smoke leaderboard cleanup failed.");
      }
      try {
        const rounds = await admin.collection<Round>("/api/admin/rounds");
        const current = rounds.find(
          (round) => round.id === activeRoundId && round.isActive,
        );
        if (current)
          await data(
            await admin.call(
              `/api/admin/rounds/${current.id}/deactivate`,
              "POST",
              {
                version: current.version,
                incompleteReason:
                  "Synthetic smoke cleanup; other teams are outside the smoke scope.",
                expectedActive: { id: current.id, version: current.version },
              },
            ),
          );
      } catch (error) {
        cleanupErrors.push(error);
        console.error("Smoke round cleanup failed.");
      }
    }
    if (cleanupErrors.length && !failed)
      throw new Error(
        "Smoke finished with cleanup failures. Check event state.",
      );
    if (!cleanupErrors.length)
      console.log(
        "Smoke cleanup finished; synthetic records are retained for review.",
      );
  }
}

main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Development smoke failed.",
  );
  process.exitCode = 1;
});
