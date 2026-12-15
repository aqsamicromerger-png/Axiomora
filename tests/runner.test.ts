import { readdir } from "node:fs/promises";
import os from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "../src/database/pool.js";
import { handlers } from "../src/jobs/handlers.js";
import { enqueueJob, getJob } from "../src/jobs/queue.js";
import { runOnce } from "../src/jobs/runner.js";
import { freshDatabase, hasDb, testEnv } from "./helpers.js";

async function tempDirs(): Promise<string[]> {
  return (await readdir(os.tmpdir())).filter((n) => n.startsWith("axiomora-") && !n.startsWith("axiomora-render-test"));
}

describe.skipIf(!hasDb)("runner", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = await freshDatabase();
  });
  afterAll(() => pool?.end());

  it("fails a job for good when its payload is unusable", async () => {
    const { job } = await enqueueJob(pool, { type: "render_test", payload: { seconds: 1 } });
    const summary = await runOnce({ env: testEnv({ FFMPEG_PATH: "/nonexistent/ffmpeg" }), pool, handlers, maxMinutes: 1 });
    expect(summary.failed + summary.retried).toBe(1);
    expect((await getJob(pool, job.id))!.lastError).toBeTruthy();
    await pool.query("delete from axiomora.jobs");
  });

  it("exits straight away when there is nothing to do", async () => {
    const summary = await runOnce({ env: testEnv(), pool, handlers, maxMinutes: 1 });
    expect(summary).toEqual({ recovered: 0, succeeded: 0, failed: 0, retried: 0 });
  });

  it("renders and validates a 1080p test video, then cleans /tmp", async () => {
    const env = testEnv();
    const before = await tempDirs();
    const { job } = await enqueueJob(pool, { type: "render_test", payload: { seconds: 2 } });
    const summary = await runOnce({ env, pool, handlers, maxMinutes: 2 });
    expect(summary.succeeded).toBe(1);

    const done = (await getJob(pool, job.id))!;
    expect(done.status).toBe("succeeded");
    const result = done.result as { video: { width: number; height: number } };
    expect(result.video).toMatchObject({ width: 1920, height: 1080 });
    expect(await tempDirs()).toEqual(before);
  });
});
