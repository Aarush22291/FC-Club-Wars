import type { ApiErrorBody, ApiSuccess } from "@/contracts/http";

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

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ClientApiError(
      0,
      "NETWORK_ERROR",
      "Could not reach the server. Check your connection and retry.",
    );
  }
  if (response.status === 204) return undefined as T;
  const body: ApiSuccess<T> | ApiErrorBody | null = await response
    .json()
    .catch(() => null);
  if (!response.ok || !body || !("data" in body)) {
    const error = body && "error" in body ? body.error : undefined;
    throw new ClientApiError(
      response.status,
      error?.code ?? "REQUEST_FAILED",
      error?.message ?? "The request could not be completed.",
      error?.fieldErrors,
    );
  }
  return body.data;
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
