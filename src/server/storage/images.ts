import sharp from "sharp";
import { ApiError } from "@/server/http/errors";

export const maxImageBytes = 5 * 1024 * 1024;
const maxMultipartBytes = maxImageBytes + 64 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", "jpeg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function sanitizeImage(
  input: Buffer,
  contentType: string,
  logo: boolean,
): Promise<Buffer> {
  if (input.length > maxImageBytes)
    throw new ApiError(413, "UPLOAD_INVALID", "The image exceeds 5 MiB.");
  if (!allowedTypes.has(contentType))
    throw new ApiError(415, "UPLOAD_INVALID", "Use a JPEG, PNG or WebP image.");
  const detected = input
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? "png"
    : input[0] === 255 && input[1] === 216 && input[2] === 255
      ? "jpeg"
      : input.toString("ascii", 0, 4) === "RIFF" &&
          input.toString("ascii", 8, 12) === "WEBP"
        ? "webp"
        : null;
  if (detected && detected !== allowedTypes.get(contentType))
    throw new ApiError(
      415,
      "UPLOAD_INVALID",
      "The file content does not match the image type.",
    );
  if (!detected)
    throw new ApiError(
      422,
      "UPLOAD_INVALID",
      "The image could not be decoded.",
    );
  try {
    const image = sharp(input, {
      limitInputPixels: 20_000_000,
      failOn: "error",
    });
    const metadata = await image.metadata();
    if (
      metadata.format !== allowedTypes.get(contentType) ||
      (metadata.pages ?? 1) !== 1
    ) {
      throw new ApiError(
        415,
        "UPLOAD_INVALID",
        "The file content does not match a supported image type.",
      );
    }
    const pipeline = image.rotate();
    const output = logo
      ? await pipeline
          .resize({
            width: 1024,
            height: 1024,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 85 })
          .toBuffer()
      : await pipeline.webp({ lossless: true }).toBuffer();
    if (output.length > maxImageBytes)
      throw new ApiError(
        413,
        "UPLOAD_INVALID",
        "The processed image exceeds 5 MiB.",
      );
    return output;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      422,
      "UPLOAD_INVALID",
      "The image could not be decoded.",
    );
  }
}

export async function readImageUpload(request: Request, logo: boolean) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data;") || !request.body)
    throw new ApiError(
      415,
      "UPLOAD_INVALID",
      "Upload an image using multipart form data.",
    );
  if (Number(request.headers.get("content-length")) > maxMultipartBytes)
    throw new ApiError(413, "UPLOAD_INVALID", "The upload is too large.");
  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxMultipartBytes) {
        await reader.cancel();
        throw new ApiError(413, "UPLOAD_INVALID", "The upload is too large.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  let form: FormData;
  try {
    form = await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": contentType },
    }).formData();
  } catch {
    throw new ApiError(400, "UPLOAD_INVALID", "The upload is malformed.");
  }
  const files = form.getAll("file");
  if (
    files.length !== 1 ||
    !(files[0] instanceof File) ||
    [...form.keys()].some((key) => key !== "file")
  )
    throw new ApiError(422, "UPLOAD_INVALID", "Choose one image file.");
  return sanitizeImage(
    Buffer.from(await files[0].arrayBuffer()),
    files[0].type,
    logo,
  );
}
