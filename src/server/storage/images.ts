import sharp from "sharp";
import { ApiError } from "@/server/http/errors";
import { mediaType } from "@/server/http/validation";

import { MAX_IMAGE_BYTES, MAX_IMAGE_LABEL } from "@/contracts/upload";

export const maxImageBytes = MAX_IMAGE_BYTES;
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
    throw new ApiError(
      413,
      "UPLOAD_INVALID",
      `The image exceeds ${MAX_IMAGE_LABEL}.`,
    );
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
    let output = logo
      ? await pipeline
          .resize({
            width: 1024,
            height: 1024,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 85 })
          .toBuffer()
      : await pipeline.clone().webp({ lossless: true }).toBuffer();
    if (!logo && output.length > maxImageBytes) {
      // Text/screenshots may compress losslessly; photographic JPEG evidence
      // needs a high-quality lossy fallback to avoid expansion beyond the cap.
      output = await pipeline.clone().webp({ quality: 92 }).toBuffer();
      if (output.length > maxImageBytes) {
        output = await pipeline
          .clone()
          .resize({
            width: 2560,
            height: 2560,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 90 })
          .toBuffer();
      }
    }
    if (output.length > maxImageBytes)
      throw new ApiError(
        413,
        "UPLOAD_INVALID",
        `The processed image exceeds ${MAX_IMAGE_LABEL}.`,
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
  if (mediaType(request) !== "multipart/form-data" || !request.body)
    throw new ApiError(
      415,
      "UPLOAD_INVALID",
      "Upload an image using multipart form data.",
    );
  if (Number(request.headers.get("content-length")) > maxMultipartBytes)
    throw new ApiError(413, "UPLOAD_INVALID", "The upload is too large.");
  let size = 0;
  let oversized = false;
  const bounded = request.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > maxMultipartBytes) {
          oversized = true;
          controller.error(new Error("Upload limit exceeded."));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
  let form: FormData;
  try {
    form = await new Response(bounded, {
      headers: {
        "Content-Type": contentType.replace(/^[^;]+/, "multipart/form-data"),
      },
    }).formData();
  } catch {
    if (oversized)
      throw new ApiError(413, "UPLOAD_INVALID", "The upload is too large.");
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
