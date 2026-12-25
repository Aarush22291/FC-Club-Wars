import { loadEnvConfig } from "@next/env";
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { assertRuntimePrivileges } from "./runtime-privileges";

loadEnvConfig(process.cwd());

const production = process.argv.includes("--production");
const required = [
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
  "NEON_AUTH_BASE_URL",
  "NEON_AUTH_COOKIE_SECRET",
  "APP_ORIGIN",
  "STORAGE_BUCKET",
  "AWS_REGION",
  "AWS_ENDPOINT_URL_S3",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
] as const;

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  for (const name of required) check(process.env[name], `${name} is missing.`);
  const runtime = new URL(process.env.DATABASE_URL!);
  const migration = new URL(process.env.DATABASE_URL_UNPOOLED!);
  const origin = new URL(process.env.APP_ORIGIN!);
  check(
    origin.origin === process.env.APP_ORIGIN,
    "APP_ORIGIN must be an exact origin.",
  );
  check(
    new URL(process.env.NEON_AUTH_BASE_URL!).protocol === "https:",
    "The Neon Auth endpoint must use HTTPS.",
  );
  check(
    process.env.NEON_AUTH_COOKIE_SECRET!.length >= 32 &&
      !/\s/.test(process.env.NEON_AUTH_COOKIE_SECRET!) &&
      new Set(process.env.NEON_AUTH_COOKIE_SECRET!).size >= 12,
    "Use a randomly generated cookie secret of at least 32 non-whitespace characters.",
  );
  check(
    !migration.hostname.includes("-pooler"),
    "Use a direct connection for migrations.",
  );
  if (production) {
    check(origin.protocol === "https:", "Production requires HTTPS.");
    check(
      process.env.NEON_BRANCH &&
        process.env.PRODUCTION_NEON_BRANCH === process.env.NEON_BRANCH &&
        ![
          "dev",
          "development",
          "staging",
          "test",
          "preview",
          "qa",
          "sandbox",
        ].includes(process.env.NEON_BRANCH.toLowerCase()),
      "Production target branch has not been confirmed.",
    );
    check(
      runtime.username !== migration.username,
      "Production runtime should use a separately scoped database role.",
    );
  }

  const pool = new Pool({ connectionString: migration.toString(), max: 1 });
  try {
    const journal = JSON.parse(
      readFileSync("drizzle/meta/_journal.json", "utf8"),
    ) as { entries: { tag: string }[] };
    const expected = journal.entries.map((entry) =>
      createHash("sha256")
        .update(readFileSync(`drizzle/${entry.tag}.sql`))
        .digest("hex"),
    );
    const applied = (
      await pool.query<{ hash: string }>(
        "select hash from drizzle.__drizzle_migrations order by created_at",
      )
    ).rows.map((row) => row.hash);
    check(
      expected.length === applied.length &&
        expected.every((hash, index) => applied[index] === hash),
      "Applied migrations differ from the repository history.",
    );
    const state = (
      await pool.query<{
        public: boolean;
        activeRounds: number;
      }>(`select (select leaderboard_public from event_settings where id = 1) as public,
      (select count(*)::int from rounds where is_active) as "activeRounds"`)
    ).rows[0];
    check(
      state.public === false,
      "Leaderboard must be private before event release.",
    );
    check(state.activeRounds === 0, "An event round is still active.");
    const {
      rows: [adminAudit],
    } = await pool.query<{ total: number; active: number }>(
      "select count(*)::int as total, count(*) filter (where is_active)::int as active from app_users where role='ADMIN'",
    );
    console.log(
      `Staff review: ${adminAudit.active} active administrators of ${adminAudit.total} total. Verify against the approved staff list.`,
    );
    const synthetic = (
      await pool.query<{ count: number }>(`select (
      (select count(*) from app_users where id like 'fixture-%') +
      (select count(*) from teams where name like 'Synthetic Club %' or name like 'Demo %') +
      (select count(*) from neon_auth."user" where email like 'clubwars-smoke-%@example.invalid')
    )::int as count`)
    ).rows[0].count;
    if (production)
      check(
        synthetic === 0,
        "Production contains synthetic development records.",
      );
    console.log(
      `Database: ${applied.length} migrations match; leaderboard private; no active rounds; ${synthetic} synthetic account/team records.`,
    );
  } finally {
    await pool.end();
  }

  if (production || runtime.username !== migration.username) {
    const runtimePool = new Pool({
      connectionString: runtime.toString(),
      max: 1,
    });
    try {
      await assertRuntimePrivileges(runtimePool);
      console.log("Database runtime role: restricted privileges passed.");
    } finally {
      await runtimePool.end();
    }
  }

  const s3 = new S3Client({
    region: process.env.AWS_REGION,
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
    },
  });
  try {
    await s3.send(
      new ListObjectsV2Command({
        Bucket: process.env.STORAGE_BUCKET!,
        MaxKeys: 1,
      }),
    );
    console.log("Object storage: authorized bucket listing passed.");
  } finally {
    s3.destroy();
  }
  console.log(
    `${production ? "Production preflight" : "Development preflight"} passed.`,
  );
}

main().catch((error) => {
  // Explicit checklist failures are safe to report. Provider/database errors may contain sensitive connection context.
  if (
    error instanceof Error &&
    !error.cause &&
    !Object.hasOwn(error, "code") &&
    !Object.hasOwn(error, "$metadata")
  )
    console.error(error.message);
  else
    console.error(
      "Release preflight failed. Check the target branch, migrations and configured provider access.",
    );
  process.exitCode = 1;
});
