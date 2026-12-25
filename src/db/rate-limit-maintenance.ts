import { sql } from "drizzle-orm";

export function expiredRateLimitsQuery(limit: number) {
  return sql`
    delete from registration_limits where key in (
      select key from registration_limits where window_start < now() - interval '1 day'
      order by window_start limit ${limit} for update skip locked
    )
  `;
}
