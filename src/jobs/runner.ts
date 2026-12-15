import os from "node:os";
import type { Env } from "../config/env.js";
import type { Pool } from "../database/pool.js";
import type { ObjectStorage } from "../providers/r2Storage.js";
import { logger } from "../utils/logger.js";
import { NonRetryableError, type JobHandler } from "./handlers.js";
import { claimNextJob, completeJob, failJob, recoverStaleJobs, updateJobProgress } from "./queue.js";

export type RunnerOptions = {
  env: Env;
  pool: Pool;
  storage: ObjectStorage | null;
  handlers: Record<string, JobHandler>;
  /** Stop claiming new jobs after this many minutes, so the cron run exits before the next one. */
  maxMinutes: number;
  shouldStop?: () => boolean;
  workerId?: string;
};

export type RunnerSummary = { recovered: number; succeeded: number; failed: number; retried: number };

/** One cron run: recover stuck jobs, process due jobs one by one, then return so the process can exit. */
export async function runOnce(opts: RunnerOptions): Promise<RunnerSummary> {
  const workerId = opts.workerId ?? `${os.hostname()}:${process.pid}`;
  const deadline = Date.now() + opts.maxMinutes * 60_000;
  const types = Object.keys(opts.handlers);
  const summary: RunnerSummary = { recovered: 0, succeeded: 0, failed: 0, retried: 0 };

  // A job "running" for longer than a whole run budget + margin belongs to a runner that died.
  summary.recovered = await recoverStaleJobs(opts.pool, opts.maxMinutes + 5);
  if (summary.recovered) logger.warn(`Recovered ${summary.recovered} stuck job(s)`);

  while (Date.now() < deadline && !opts.shouldStop?.()) {
    const job = await claimNextJob(opts.pool, workerId, types);
    if (!job) break;
    const handler = opts.handlers[job.type]!;
    logger.info(`Job ${job.id} (${job.type}) started, attempt ${job.attempts}/${job.maxAttempts}`);
    try {
      const result = await handler(job, {
        env: opts.env,
        storage: opts.storage,
        reportProgress: (p) => updateJobProgress(opts.pool, job.id, p),
      });
      await completeJob(opts.pool, job.id, result);
      summary.succeeded++;
      logger.info(`Job ${job.id} succeeded`);
    } catch (error) {
      const status = await failJob(opts.pool, job.id, error, !(error instanceof NonRetryableError));
      if (status === "queued") summary.retried++;
      else summary.failed++;
      logger.error(`Job ${job.id} ${status === "queued" ? "failed, will retry" : "failed"}`, error);
    }
  }
  return summary;
}
