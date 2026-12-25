import { z } from "zod";
import { jsonData } from "./errors";
import { readQuery, validate } from "./validation";

export type ListPage = { limit: number; offset: number; take: number };
const params = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

export function readListPage(request: Request, ...filters: string[]): ListPage {
  const query = readQuery(request, "limit", "offset", ...filters);
  const { limit, offset } = validate(params, {
    limit: query.get("limit") ?? undefined,
    offset: query.get("offset") ?? undefined,
  });
  return { limit, offset, take: limit + 1 };
}

export function jsonPage<T>(rows: T[], page: ListPage) {
  const response = jsonData(rows.slice(0, page.limit));
  if (rows.length > page.limit)
    response.headers.set("X-Next-Offset", String(page.offset + page.limit));
  return response;
}
