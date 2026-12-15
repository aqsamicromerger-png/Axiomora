import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "../src/database/pool.js";
import { runMigrations } from "../src/database/migrate.js";
import {
  backoffSeconds,
  claimNextJob,
  completeJob,
  enqueueJob,
  failJob,
  getJob,
  recoverStaleJobs,
} from "../src/jobs/queue.js";
import { localDate, scheduleDailyRun } from "../src/workflows/dailyRun.js";
import { freshDatabase, hasDb } from "./helpers.js";

describe("backoff", () => {
  it("doubles from 1 minute and caps at 1 hour", () => {
    expect([1, 2, 3, 10].map(backoffSeconds)).toEqual([60, 120, 240, 3600]);
  });
});

describe("localDate", () => {
  it("uses the channel timezone, not UTC", () => {
    // 20:30 UTC on 15 Dec is already 16 Dec in Karachi (UTC+5)
    const at = new Date("2026-12-15T20:30:00Z");
    expect(localDate("Asia/Karachi", at)).toBe("2026-12-16");
    expect(localDate("UTC", at)).toBe("2026-12-15");
  });
});

describe.skipIf(!hasDb)("PostgreSQL job queue", () => {
  let pool: Pool;
  beforeAll(async () => {
    pool = await freshDatabase();
  });
  afterAll(() => pool?.end());

  it("migrations are idempotent and switch on row level security", async () => {
    expect(await runMigrations(pool)).toEqual([]);
    const { rows } = await pool.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'axiomora' and c.relkind = 'r' order by 1`,
    );
    expect(rows.map((r) => r.relname)).toEqual(["audit_log", "daily_runs", "jobs", "oauth_tokens", "schema_migrations", "videos"]);
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);
  });

  it("does not create a duplicate job for the same idempotency key", async () => {
    const a = await enqueueJob(pool, { type: "demo_job", idempotencyKey: "same-key" });
    const b = await enqueueJob(pool, { type: "demo_job", idempotencyKey: "same-key" });
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.job.id).toBe(a.job.id);
  });

  it("never gives the same job to two runners at once (SKIP LOCKED)", async () => {
    await pool.query("delete from axiomora.jobs");
    for (let i = 0; i < 5; i++) await enqueueJob(pool, { type: "race_job" });
    const claims = await Promise.all(Array.from({ length: 8 }, (_, i) => claimNextJob(pool, `worker-${i}`, ["race_job"])));
    const ids = claims.filter((j) => j !== null).map((j) => j!.id);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
  });

  it("runs higher priority first and leaves future jobs alone", async () => {
    await pool.query("delete from axiomora.jobs");
    await enqueueJob(pool, { type: "p_job", payload: { n: "later" }, runAfter: new Date(Date.now() + 3_600_000), priority: 50 });
    await enqueueJob(pool, { type: "p_job", payload: { n: "low" } });
    await enqueueJob(pool, { type: "p_job", payload: { n: "high" }, priority: 10 });
    expect((await claimNextJob(pool, "w", ["p_job"]))!.payload.n).toBe("high");
    expect((await claimNextJob(pool, "w", ["p_job"]))!.payload.n).toBe("low");
    expect(await claimNextJob(pool, "w", ["p_job"])).toBeNull();
  });

  it("retries with a delay, then fails for good after max attempts", async () => {
    const { job } = await enqueueJob(pool, { type: "flaky_job", maxAttempts: 2 });
    await claimNextJob(pool, "w", ["flaky_job"]);
    expect(await failJob(pool, job.id, new Error("network down"))).toBe("queued");
    const retry = (await getJob(pool, job.id))!;
    expect(new Date(retry.runAfter).getTime()).toBeGreaterThan(Date.now() + 50_000);
    expect(retry.lastError).toBe("network down");

    await pool.query("update axiomora.jobs set run_after = now() where id = $1", [job.id]);
    await claimNextJob(pool, "w", ["flaky_job"]);
    expect(await failJob(pool, job.id, new Error("still down"))).toBe("failed");
    expect((await getJob(pool, job.id))!.finishedAt).not.toBeNull();
  });

  it("does not retry non-retryable failures", async () => {
    const { job } = await enqueueJob(pool, { type: "bad_input_job", maxAttempts: 5 });
    await claimNextJob(pool, "w", ["bad_input_job"]);
    expect(await failJob(pool, job.id, new Error("invalid"), false)).toBe("failed");
  });

  it("recovers jobs left running by a runner that died", async () => {
    const { job } = await enqueueJob(pool, { type: "stuck_job" });
    await claimNextJob(pool, "dead-worker", ["stuck_job"]);
    await pool.query("update axiomora.jobs set locked_at = now() - interval '1 hour' where id = $1", [job.id]);
    expect(await recoverStaleJobs(pool, 17)).toBe(1);
    expect((await getJob(pool, job.id))!.status).toBe("queued");
  });

  it("saves results on success", async () => {
    const { job } = await enqueueJob(pool, { type: "ok_job" });
    await claimNextJob(pool, "w", ["ok_job"]);
    await completeJob(pool, job.id, { answer: 42 });
    expect(await getJob(pool, job.id)).toMatchObject({ status: "succeeded", progress: 100, result: { answer: 42 } });
  });

  it("creates exactly one daily run and one job per channel per day, even with parallel calls", async () => {
    const channel = "UC" + "x".repeat(22);
    const results = await Promise.all([1, 2, 3, 4].map(() => scheduleDailyRun(pool, channel, "2026-12-16")));
    expect(results.filter((r) => r.created)).toHaveLength(1);
    const { rows } = await pool.query("select count(*)::int as n from axiomora.jobs where type = 'daily_pipeline'");
    expect(rows[0].n).toBe(1);
    const again = await scheduleDailyRun(pool, channel, "2026-12-16");
    expect(again.created).toBe(false);
    expect(again.jobId).toBe(results.find((r) => r.created)!.jobId);
  });
});
