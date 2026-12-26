import type { z } from "zod";
import { validApiRead } from "@/contracts/read-contracts";

export class ClientApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fieldErrors?: Record<string, string>,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

export type ApiResult<T> = {
  data: T;
  etag: string | null;
  nextOffset: number | null;
};
export type ConditionalApiResult<T> =
  | { notModified: true; etag: string | null }
  | ({ notModified: false } & ApiResult<T>);
export type ApiRequestOptions = { signal?: AbortSignal };

function object(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function invalidResponse(
  message = "The server returned an unexpected response.",
) {
  return new ClientApiError(502, "INVALID_RESPONSE", message);
}

async function request<T>(
  path: string,
  init: RequestInit,
  decode: (response: Response, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const timeout = AbortSignal.timeout(15_000);
  const signal = init.signal
    ? AbortSignal.any([init.signal, timeout])
    : timeout;
  try {
    const response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    return await decode(response, signal);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    if (timeout.aborted)
      throw new ClientApiError(
        0,
        "REQUEST_TIMEOUT",
        "The request timed out. Reload the latest state before retrying.",
      );
    if (error instanceof ClientApiError) throw error;
    throw new ClientApiError(
      0,
      "NETWORK_ERROR",
      "Could not reach the server. Check your connection and retry.",
    );
  }
}

async function readResponseJson(
  response: Response,
  signal: AbortSignal,
): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    return undefined;
  }
}

function responseError(status: number, body: unknown) {
  const error = object(body) && object(body.error) ? body.error : undefined;
  const fields =
    error &&
    object(error.fieldErrors) &&
    Object.values(error.fieldErrors).every((value) => typeof value === "string")
      ? (error.fieldErrors as Record<string, string>)
      : undefined;
  return new ClientApiError(
    status,
    typeof error?.code === "string" ? error.code : "REQUEST_FAILED",
    typeof error?.message === "string"
      ? error.message
      : "The request could not be completed.",
    fields,
    typeof error?.requestId === "string" ? error.requestId : undefined,
  );
}

async function decodeJson<T>(
  response: Response,
  signal: AbortSignal,
  path: string,
  method: string,
  schema?: z.ZodType<T>,
): Promise<ApiResult<T>> {
  if (response.status === 204) {
    if (schema && !schema.safeParse(undefined).success) throw invalidResponse();
    return {
      data: undefined as T,
      etag: response.headers.get("etag"),
      nextOffset: null,
    };
  }
  const body = await readResponseJson(response, signal);
  if (!response.ok) throw responseError(response.status, body);
  if (!object(body) || !Object.hasOwn(body, "data")) throw invalidResponse();
  let data: T;
  if (schema) {
    const parsed = schema.safeParse(body.data);
    if (!parsed.success) throw invalidResponse();
    data = parsed.data;
  } else {
    if (method === "GET" && !validApiRead(path, body.data))
      throw invalidResponse();
    data = body.data as T;
  }
  const next = response.headers.get("x-next-offset");
  let nextOffset: number | null = null;
  if (next !== null) {
    const offset = Number(next);
    const currentOffset = Number(
      new URL(path, "http://clubwars.local").searchParams.get("offset") ?? 0,
    );
    if (
      !/^\d+$/.test(next) ||
      !Number.isSafeInteger(offset) ||
      offset <= 0 ||
      offset <= currentOffset ||
      offset > 1_000_000
    )
      throw invalidResponse("The server returned invalid pagination.");
    nextOffset = offset;
  }
  return { data, etag: response.headers.get("etag"), nextOffset };
}

export async function apiResult<T>(
  path: string,
  init: RequestInit = {},
  schema?: z.ZodType<T>,
): Promise<ApiResult<T>> {
  const overallTimeout = AbortSignal.timeout(30_000);
  const requestInit = {
    ...init,
    signal: init.signal
      ? AbortSignal.any([init.signal, overallTimeout])
      : overallTimeout,
  };
  const method = init.method ?? "GET";
  async function page(url: string) {
    try {
      return await request(url, requestInit, (response, signal) =>
        decodeJson(response, signal, url, method, schema),
      );
    } catch (error) {
      if (!init.signal?.aborted && overallTimeout.aborted)
        throw new ClientApiError(
          0,
          "REQUEST_TIMEOUT",
          "The request timed out. Try again.",
        );
      throw error;
    }
  }
  const first = await page(path);
  const url = new URL(path, "http://clubwars.local");
  // Unbounded collection reads retain the existing all-pages behavior.
  // Explicit limit/offset reads return one page and its continuation metadata.
  if (
    method !== "GET" ||
    first.nextOffset === null ||
    url.searchParams.has("limit") ||
    url.searchParams.has("offset") ||
    !Array.isArray(first.data)
  )
    return first;
  const all = [...first.data];
  let next: number | null = first.nextOffset;
  let previous = 0;
  while (next !== null) {
    if (next <= previous)
      throw invalidResponse("The server returned invalid pagination.");
    previous = next;
    url.searchParams.set("offset", String(next));
    const result = await page(url.pathname + url.search);
    if (!Array.isArray(result.data))
      throw invalidResponse("The server returned an unexpected collection.");
    all.push(...result.data);
    next = result.nextOffset;
  }
  return { data: all as T, etag: first.etag, nextOffset: null };
}

/** @deprecated Dashboard callers should use a typed domain operation from @/lib/api. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  return (await apiResult<T>(path, init)).data;
}

export const jsonRequest = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined
    ? {}
    : {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
});

// The caller owns a previously received representation. A 304 has no body,
// and the server still authenticates/authorizes the conditional request.
export function conditionalResult<T>(
  path: string,
  schema: z.ZodType<T>,
  etag: string,
  options: ApiRequestOptions = {},
): Promise<ConditionalApiResult<T>> {
  return request<ConditionalApiResult<T>>(
    path,
    { ...options, headers: { "If-None-Match": etag } },
    async (response, signal) => {
      if (response.status === 304)
        return { notModified: true, etag: response.headers.get("etag") };
      const result = await decodeJson(response, signal, path, "GET", schema);
      return { notModified: false, ...result };
    },
  );
}

export function binaryResponse(
  path: string,
  mediaType: string,
  options: ApiRequestOptions = {},
): Promise<Response> {
  return request(path, options, async (response, signal) => {
    if (!response.ok)
      throw responseError(
        response.status,
        await readResponseJson(response, signal),
      );
    if (
      response.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== mediaType ||
      !response.body
    ) {
      await response.body?.cancel().catch(() => {});
      throw invalidResponse("The server returned an unexpected file response.");
    }
    return response;
  });
}
