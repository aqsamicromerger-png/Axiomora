import { HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { requireIntegration, type Env } from "../config/env.js";

/** Minimal storage interface so jobs can be tested without Cloudflare. */
export type ObjectStorage = {
  bucket: string;
  putFile(key: string, file: string, contentType: string): Promise<{ key: string; sizeBytes: number }>;
  headObject(key: string): Promise<{ sizeBytes: number } | null>;
};

/** Cloudflare R2 through its S3-compatible API. The bucket stays private. */
export function createR2Storage(env: Env): ObjectStorage {
  requireIntegration(env, "storage");
  const bucket = env.R2_BUCKET!;
  const client = new S3Client({
    region: "auto",
    endpoint: env.R2_ENDPOINT ?? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    forcePathStyle: !!env.R2_ENDPOINT,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY! },
  });

  return {
    bucket,
    async putFile(key, file, contentType) {
      const { size } = await stat(file);
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: createReadStream(file),
          ContentLength: size,
          ContentType: contentType,
        }),
      );
      return { key, sizeBytes: size };
    },
    async headObject(key) {
      try {
        const res = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return { sizeBytes: res.ContentLength ?? 0 };
      } catch (error) {
        const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 404) return null;
        throw error;
      }
    },
  };
}
