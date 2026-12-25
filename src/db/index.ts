import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getDatabaseUrl } from "@/server/env";
import * as schema from "./schema";

const globalDatabase = globalThis as typeof globalThis & {
  clubWarsPool?: Pool;
};

export function getDb() {
  globalDatabase.clubWarsPool ??= new Pool({
    connectionString: getDatabaseUrl(),
    max: 5,
  });
  return drizzle({ client: globalDatabase.clubWarsPool, schema });
}
