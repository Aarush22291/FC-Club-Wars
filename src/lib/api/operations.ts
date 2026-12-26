import type { z } from "zod";
import {
  apiResult,
  binaryResponse,
  jsonRequest,
  type ApiRequestOptions,
  type ApiResult,
} from "../api-client";

export type ApiQuery<T> = {
  /** Stable request identity, including all query parameters. */
  readonly key: string;
  fetch(options?: ApiRequestOptions): Promise<ApiResult<T>>;
  get(options?: ApiRequestOptions): Promise<T>;
};

export type Pagination = { limit?: number; offset?: number };

export function query<T>(path: string, response: z.ZodType<T>): ApiQuery<T> {
  const fetchResult = (options?: ApiRequestOptions) =>
    apiResult(path, options, response);
  return {
    key: path,
    fetch: fetchResult,
    async get(options) {
      return (await fetchResult(options)).data;
    },
  };
}

export async function mutate<T>(
  path: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  response: z.ZodType<T>,
  body?: unknown,
  options?: ApiRequestOptions,
): Promise<T> {
  return (
    await apiResult(
      path,
      { ...jsonRequest(method, body), ...options },
      response,
    )
  ).data;
}

export function withQuery(
  path: string,
  params: Record<string, string | number | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  search.sort();
  const encoded = search.toString();
  return encoded ? `${path}?${encoded}` : path;
}

export const segment = encodeURIComponent;

export type BinaryResource = {
  /** Use this URL directly in an anchor or image to keep browser streaming. */
  readonly url: string;
  fetch(options?: ApiRequestOptions): Promise<Response>;
};

export function binary(
  path: string,
  mediaType: "image/webp" | "text/csv",
): BinaryResource {
  return {
    url: path,
    fetch: (options) => binaryResponse(path, mediaType, options),
  };
}
