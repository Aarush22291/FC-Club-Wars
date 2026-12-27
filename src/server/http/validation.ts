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

// Check both the declared length and the actual streamed bytes, including chunked requests.
export async function readBoundedBody(
  request: Request,
  maximum: number,
): Promise<Buffer> {
  const tooLarge = () =>
    new ApiError(413, "VALIDATION_ERROR", "The request body is too large.");
  if (Number(request.headers.get("content-length")) > maximum) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);

  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "VALIDATION_ERROR", "Malformed request body.");
  } finally {
    reader.releaseLock();
  }
}

export async function readJson<T extends z.ZodType>(
  request: Request,
  schema: T,
  maximum = 1024 * 1024,
): Promise<z.output<T>> {
  if (mediaType(request) !== "application/json")
    throw new ApiError(415, "VALIDATION_ERROR", "Use application/json.");
  const bytes = await readBoundedBody(request, maximum);
  let input: unknown;
  try {
    input = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "Malformed JSON request.");
  }
  return validate(schema, input);
}

export function mediaType(request: Request): string {
  return (request.headers.get("content-type") ?? "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
}

export function readQuery(request: Request, ...allowed: string[]) {
  const query = new URL(request.url).searchParams;
  const seen = new Set<string>();
  for (const key of query.keys()) {
    if (!allowed.includes(key) || seen.has(key))
      throw new ApiError(
        422,
        "VALIDATION_ERROR",
        "Unknown or repeated query parameter.",
      );
    seen.add(key);
  }
  return query;
}
