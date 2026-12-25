import { diagnostic } from "./diagnostics";
import { randomUUID } from "node:crypto";
import type { ApiErrorBody, ApiErrorCode, ApiSuccess } from "@/contracts/http";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function jsonData<T>(data: T, status = 200): Response {
  const body: ApiSuccess<T> = { data };
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function errorResponse(error: unknown): Response {
  const requestId = randomUUID();
  const known = error instanceof ApiError;
  if (!known || error.status >= 500) {
    console.error("API request failed", { requestId, ...diagnostic(error) });
  }
  const body: ApiErrorBody = {
    error: {
      code: known ? error.code : "INTERNAL_ERROR",
      message: known ? error.message : "An unexpected error occurred.",
      ...(known && error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
      requestId,
    },
  };
  return Response.json(body, {
    status: known ? error.status : 500,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
