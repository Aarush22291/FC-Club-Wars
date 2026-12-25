import { loadEnvConfig } from "@next/env";
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";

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
    process.env.NEON_AUTH_COOKIE_SECRET!.length >= 32,
    "The cookie secret is too short.",
  );
  check(
    !migration.hostname.includes("-pooler"),
    "Use a direct connection for migrations.",
  );
  if (production) {
    check(origin.protocol === "https:", "Production requires HTTPS.");
    check(
      process.env.NEON_BRANCH &&
        !/development|staging|test/i.test(process.env.NEON_BRANCH),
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
      const {
        rows: [privileges],
      } = await runtimePool.query<{
        schemaCreate: boolean;
        protectedDelete: boolean;
        authWrite: boolean;
        authIdentityRead: boolean;
        roleUpdate: boolean;
      }>(`select
        has_schema_privilege(current_user, 'public', 'CREATE') as "schemaCreate",
        (has_table_privilege(current_user, 'public.teams', 'DELETE') or has_table_privilege(current_user, 'public.attendance', 'DELETE') or has_table_privilege(current_user, 'public.evaluations', 'DELETE')) as "protectedDelete",
        (has_any_column_privilege(current_user, 'neon_auth."user"', 'INSERT') or has_any_column_privilege(current_user, 'neon_auth."user"', 'UPDATE') or has_table_privilege(current_user, 'neon_auth."user"', 'DELETE')) as "authWrite",
        has_column_privilege(current_user, 'public.app_users', 'role', 'UPDATE') as "roleUpdate",
        (has_column_privilege(current_user, 'neon_auth."user"', 'id', 'SELECT') and has_column_privilege(current_user, 'neon_auth."user"', 'name', 'SELECT') and has_column_privilege(current_user, 'neon_auth."user"', 'email', 'SELECT')) as "authIdentityRead"`);
      check(
        privileges.authIdentityRead &&
          !privileges.schemaCreate &&
          !privileges.protectedDelete &&
          !privileges.authWrite &&
          !privileges.roleUpdate,
        "Runtime database role is missing required identity access or has excessive privileges.",
      );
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
