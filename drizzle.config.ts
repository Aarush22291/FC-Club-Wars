import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

loadEnvConfig(process.cwd());

const url = process.env.DATABASE_URL_UNPOOLED;
if (
  process.argv.includes("migrate") ||
  process.argv.includes("push") ||
  process.argv.includes("pull") ||
  process.argv.includes("studio")
) {
  if (!url)
    throw new Error(
      "Set DATABASE_URL_UNPOOLED to the direct migration connection.",
    );
  let parsed: URL | undefined;
  try {
    parsed = new URL(url);
  } catch {
    /* Avoid logging a malformed credential URL. */
  }
  if (
    !parsed ||
    !["postgres:", "postgresql:"].includes(parsed.protocol) ||
    parsed.hostname.includes("-pooler")
  )
    throw new Error(
      "DATABASE_URL_UNPOOLED must be a direct PostgreSQL connection.",
    );
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  ...(url ? { dbCredentials: { url } } : {}),
  strict: true,
});
