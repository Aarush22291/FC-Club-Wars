import "server-only";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";

let client: S3Client | undefined;

function storage() {
  const bucket = process.env.STORAGE_BUCKET;
  if (
    !bucket ||
    !process.env.AWS_REGION ||
    !process.env.AWS_ENDPOINT_URL_S3 ||
    !process.env.AWS_ACCESS_KEY_ID ||
    !process.env.AWS_SECRET_ACCESS_KEY
  )
    throw new Error("Private object storage is not configured.");
  client ??= new S3Client({
    forcePathStyle: true,
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    region: process.env.AWS_REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });
  return { client, bucket };
}

export async function uploadObject(
  kind: "logo" | "payment",
  teamId: string,
  image: Buffer,
): Promise<string> {
  const key = `${kind}/${teamId}/${randomUUID()}.webp`;
  const { client, bucket } = storage();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: image,
      ContentType: "image/webp",
      CacheControl: "no-store",
    }),
  );
  return key;
}

export async function deleteObject(key: string) {
  const { client, bucket } = storage();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export async function objectResponse(key: string) {
  const { client, bucket } = storage();
  const result = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  if (!result.Body) throw new Error("Storage object has no body.");
  return new Response(result.Body.transformToWebStream(), {
    headers: {
      "Content-Type": "image/webp",
      ...(result.ContentLength === undefined
        ? {}
        : { "Content-Length": String(result.ContentLength) }),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
