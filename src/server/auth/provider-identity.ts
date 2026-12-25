import "server-only";
import { sql } from "drizzle-orm";
import type { Reader } from "@/server/services/access";
import { ApiError } from "@/server/http/errors";

export async function providerIdentity(db: Reader, id: string) {
  try {
    const result = await db.execute<{
      id: string;
      name: string;
      email: string;
    }>(
      sql`select id::text as id, name, email from neon_auth."user" where id = ${id}`,
    );
    const user = result.rows[0];
    if (!user) throw new ApiError(404, "NOT_FOUND", "Identity not found.");
    return user;
  } catch (error) {
    const cause = error instanceof Error ? (error.cause ?? error) : error;
    if (
      typeof cause === "object" &&
      cause !== null &&
      "code" in cause &&
      cause.code === "22P02"
    ) {
      throw new ApiError(404, "NOT_FOUND", "Identity not found.");
    }
    throw error;
  }
}
