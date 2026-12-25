import { z } from "zod";
import { ApiError } from "./errors";

export function validate<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const fieldErrors: Record<string, string> = Object.create(null);
  for (const issue of result.error.issues) {
    const field = issue.path.join(".") || "_request";
    fieldErrors[field] ??= issue.message;
  }
  throw new ApiError(
    422,
    "VALIDATION_ERROR",
    "Invalid request fields.",
    fieldErrors,
  );
}

export async function readJson<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.output<T>> {
  const maximum = 1024 * 1024;
  if (Number(request.headers.get("content-length")) > maximum)
    throw new ApiError(
      413,
      "VALIDATION_ERROR",
      "The JSON request is too large.",
    );
  let input: unknown;
  const reader = request.body?.getReader();
  if (!reader)
    throw new ApiError(400, "VALIDATION_ERROR", "Malformed JSON request.");
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        throw new ApiError(
          413,
          "VALIDATION_ERROR",
          "The JSON request is too large.",
        );
      }
      chunks.push(Buffer.from(value));
    }
    input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "VALIDATION_ERROR", "Malformed JSON request.");
  } finally {
    reader.releaseLock();
  }
  return validate(schema, input);
}
