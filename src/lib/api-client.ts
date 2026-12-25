import { validApiRead } from "@/contracts/read-contracts";

export class ClientApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

type Result<T> = { data: T; etag: string | null; nextOffset: number | null };

function object(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

async function requestPage<T>(
  path: string,
  init: RequestInit,
): Promise<Result<T> & { next: string | null }> {
  const timeout = AbortSignal.timeout(15_000);
  const signal = init.signal
    ? AbortSignal.any([init.signal, timeout])
    : timeout;
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    if (response.status === 204)
      return { data: undefined as T, etag: null, nextOffset: null, next: null };
    try {
      body = await response.json();
    } catch (error) {
      if (signal.aborted) throw error;
    }
  } catch (error) {
    if (init.signal?.aborted) throw error;
    if (timeout.aborted)
      throw new ClientApiError(
        0,
        "REQUEST_TIMEOUT",
        "The request timed out. Reload the latest state before retrying.",
      );
    throw new ClientApiError(
      0,
      "NETWORK_ERROR",
      "Could not reach the server. Check your connection and retry.",
    );
  }
  if (!response.ok) {
    const error = object(body) && object(body.error) ? body.error : undefined;
    const fields =
      error &&
      object(error.fieldErrors) &&
      Object.values(error.fieldErrors).every(
        (value) => typeof value === "string",
      )
        ? (error.fieldErrors as Record<string, string>)
        : undefined;
    throw new ClientApiError(
      response.status,
      typeof error?.code === "string" ? error.code : "REQUEST_FAILED",
      typeof error?.message === "string"
        ? error.message
        : "The request could not be completed.",
      fields,
    );
  }
  if (
    !object(body) ||
    !Object.hasOwn(body, "data") ||
    ((init.method ?? "GET") === "GET" && !validApiRead(path, body.data))
  ) {
    throw new ClientApiError(
      502,
      "INVALID_RESPONSE",
      "The server returned an unexpected response.",
    );
  }
  const next = response.headers.get("x-next-offset");
  const nextOffset = next === null ? null : Number(next);
  if (
    nextOffset !== null &&
    (!Number.isSafeInteger(nextOffset) ||
      nextOffset <= 0 ||
      nextOffset > 1_000_000)
  ) {
    throw new ClientApiError(
      502,
      "INVALID_RESPONSE",
      "The server returned invalid pagination.",
    );
  }
  return {
    data: body.data as T,
    etag: response.headers.get("etag"),
    next,
    nextOffset,
  };
}

export async function apiResult<T>(
  path: string,
  init: RequestInit = {},
): Promise<Result<T>> {
  const overallTimeout = AbortSignal.timeout(30_000);
  const requestInit = {
    ...init,
    signal: init.signal
      ? AbortSignal.any([init.signal, overallTimeout])
      : overallTimeout,
  };
  async function page<R>(url: string) {
    try {
      return await requestPage<R>(url, requestInit);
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
  const first = await page<T>(path);
  const url = new URL(path, "http://clubwars.local");
  // Existing dashboards consume entire collection snapshots. Explicit
  // limit/offset requests stay single-page for consumers that paginate.
  if (
    (init.method ?? "GET") !== "GET" ||
    !first.next ||
    url.searchParams.has("limit") ||
    url.searchParams.has("offset") ||
    !Array.isArray(first.data)
  )
    return first;
  const all = [...first.data];
  let next: string | null = first.next;
  let previous = 0;
  while (next) {
    const offset = Number(next);
    if (
      !Number.isSafeInteger(offset) ||
      offset <= previous ||
      offset > 1_000_000
    ) {
      throw new ClientApiError(
        502,
        "INVALID_RESPONSE",
        "The server returned invalid pagination.",
      );
    }
    previous = offset;
    url.searchParams.set("offset", next);
    const result = await page<unknown[]>(url.pathname + url.search);
    if (!Array.isArray(result.data))
      throw new ClientApiError(
        502,
        "INVALID_RESPONSE",
        "The server returned an unexpected collection.",
      );
    all.push(...result.data);
    next = result.next;
  }
  return { data: all as T, etag: first.etag, nextOffset: null };
}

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
