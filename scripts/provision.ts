import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import { appUsers } from "../src/db/schema";

loadEnvConfig(process.cwd());

async function main() {
  const [id, rawRole] = process.argv.slice(2);
  const role = z.enum(["ADMIN", "JUDGE"]).parse(rawRole);
  if (!id || !process.env.DATABASE_URL_UNPOOLED) {
    throw new Error(
      "Provide an existing Neon Auth user ID and ADMIN or JUDGE role, and set DATABASE_URL_UNPOOLED.",
    );
  }
  const url = new URL(process.env.DATABASE_URL_UNPOOLED);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.hostname.includes("-pooler")
  )
    throw new Error("Provisioning requires a direct PostgreSQL connection.");

  const pool = new Pool({
    connectionString: url.toString(),
  });
  const db = drizzle({ client: pool });
  try {
    // The managed schema is read-only to the application. Verify the identity before granting app access.
    const identity = await pool.query(
      'select id from neon_auth."user" where id::text = $1',
      [id],
    );
    if (!identity.rowCount)
      throw new Error("No matching Neon Auth identity exists.");

    const created = await db
      .insert(appUsers)
      .values({ id, role })
      .onConflictDoNothing()
      .returning({ id: appUsers.id });
    if (!created.length)
      throw new Error(
        "An application account already exists. Review its role separately.",
      );
    console.log(`Provisioned ${role} application access.`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  // PostgreSQL errors may contain database details. Only show our own safe failure summary.
  if (error instanceof z.ZodError)
    console.error("The role must be ADMIN or JUDGE.");
  else
    console.error(
      "Provisioning failed. Verify the database, existing identity, and account state.",
    );
  process.exitCode = 1;
});
