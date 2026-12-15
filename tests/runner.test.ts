import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { readdir } from "node:fs/promises";
import os from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "../src/database/pool.js";
import { handlers } from "../src/jobs/handlers.js";
import { enqueueJob, getJob } from "../src/jobs/queue.js";
import { runOnce } from "../src/jobs/runner.js";
import { createR2Storage } from "../src/providers/r2Storage.js";
import { freshDatabase, hasDb, TEST_S3_ENDPOINT, testEnv } from "./helpers.js";

const s3 = {
  R2_ACCOUNT_ID: "test-account",
  R2_ACCESS_KEY_ID: "testing",
  R2_SECRET_ACCESS_KEY: "testing",
  R2_BUCKET: "axiomora-test",
  R2_ENDPOINT: TEST_S3_ENDPOINT ?? "",
};

async function tempDirs(): Promise<string[]> {
  return (await readdir(os.tmpdir())).filter((n) => n.startsWith("axiomora-") && !n.startsWith("axiomora-render-test"));
}

describe.skipIf(!hasDb)("runner", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = await freshDatabase();
  });
  afterAll(() => pool?.end());

  it("fails render_test for good, with a clear error, when storage is not configured", async () => {
    const { job } = await enqueueJob(pool, { type: "render_test", payload: { seconds: 1 } });
    const summary = await runOnce({ env: testEnv(), pool, storage: null, handlers, maxMinutes: 1 });
    expect(summary).toMatchObject({ failed: 1, succeeded: 0 });
    expect(await getJob(pool, job.id)).toMatchObject({ status: "failed", lastError: expect.stringMatching(/R2/) });
  });

  it("exits straight away when there is nothing to do", async () => {
    const summary = await runOnce({ env: testEnv(), pool, storage: null, handlers, maxMinutes: 1 });
    expect(summary).toEqual({ recovered: 0, succeeded: 0, failed: 0, retried: 0 });
  });

  it.skipIf(!TEST_S3_ENDPOINT)("renders, validates, uploads to S3-compatible storage and cleans /tmp", async () => {
    const env = testEnv(s3);
    const client = new S3Client({
      region: "auto",
      endpoint: TEST_S3_ENDPOINT,
      forcePathStyle: true,
      credentials: { accessKeyId: "testing", secretAccessKey: "testing" },
    });
    await client.send(new CreateBucketCommand({ Bucket: s3.R2_BUCKET })).catch(() => undefined);
    const storage = createR2Storage(env);
    const before = await tempDirs();

    const { job } = await enqueueJob(pool, { type: "render_test", payload: { seconds: 2 } });
    const summary = await runOnce({ env, pool, storage, handlers, maxMinutes: 2 });
    expect(summary.succeeded).toBe(1);

    const done = (await getJob(pool, job.id))!;
    expect(done.status).toBe("succeeded");
    const result = done.result as { storageKey: string; video: { width: number; sizeBytes: number } };
    expect(result.storageKey).toBe(`test-renders/${job.id}.mp4`);
    expect(result.video.width).toBe(1920);
    expect(await storage.headObject(result.storageKey)).toEqual({ sizeBytes: result.video.sizeBytes });
    expect(await tempDirs()).toEqual(before);
  });
});
