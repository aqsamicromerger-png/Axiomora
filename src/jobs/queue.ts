import { z } from "zod";
import type { Pool } from "../database/pool.js";

/**
 * PostgreSQL-backed job queue (no Redis).
 * Workers claim jobs with FOR UPDATE SKIP LOCKED, so two runners never take the same job.
 */

export const jobTypeSchema = z.string().regex(/^[a-z][a-z0-9_]{1,62}$/, "lowercase letters, digits and _ only");

export const enqueueSchema = z.object({
  type: jobTypeSchema,
  payload: z.record(z.string(), z.unknown()).default({}),
  priority: z.number().int().min(-100).max(100).default(0),
  maxAttempts: z.number().int().min(1).max(10).default(3),
  runAfter: z.date().optional(),
  idempotencyKey: z.string().min(1).max(200).optional(),
});
export type EnqueueInput = z.input<typeof enqueueSchema>;

export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export type Job = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  priority: number;
  attempts: number;
  maxAttempts: number;
  runAfter: string;
  lockedBy: string | null;
  progress: number;
  lastError: string | null;
  result: Record<string, unknown> | null;
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
};

type JobRow = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  priority: number;
  attempts: number;
  max_attempts: number;
  run_after: Date;
  locked_by: string | null;
  progress: number;
  last_error: string | null;
  result: Record<string, unknown> | null;
  idempotency_key: string | null;
  created_at: Date;
  updated_at: Date;
  finished_at: Date | null;
};

function toJob(r: JobRow): Job {
  return {
    id: r.id,
    type: r.type,
    payload: r.payload,
    status: r.status,
    priority: r.priority,
    attempts: r.attempts,
    maxAttempts: r.max_attempts,
    runAfter: r.run_after.toISOString(),
    lockedBy: r.locked_by,
    progress: r.progress,
    lastError: r.last_error,
    result: r.result,
    idempotencyKey: r.idempotency_key,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    finishedAt: r.finished_at ? r.finished_at.toISOString() : null,
  };
}

/** Error text stored in the database is trimmed so one huge stack trace can't bloat the table. */
function shortError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, 2000);
}

/** Retry delay: 1 min, 2 min, 4 min … capped at 60 min. */
export function backoffSeconds(attempts: number): number {
  return Math.min(60 * 2 ** Math.max(0, attempts - 1), 3600);
}

/**
 * Adds a job. With an idempotencyKey, adding the same job twice returns the existing one
 * (created=false) instead of creating a duplicate.
 */
export async function enqueueJob(pool: Pool, input: EnqueueInput): Promise<{ job: Job; created: boolean }> {
  const v = enqueueSchema.parse(input);
  const inserted = await pool.query<JobRow>(
    `insert into axiomora.jobs (type, payload, priority, max_attempts, run_after, idempotency_key)
     values ($1, $2, $3, $4, coalesce($5, now()), $6)
     on conflict (idempotency_key) do nothing
     returning *`,
    [v.type, JSON.stringify(v.payload), v.priority, v.maxAttempts, v.runAfter ?? null, v.idempotencyKey ?? null],
  );
  if (inserted.rows[0]) return { job: toJob(inserted.rows[0]), created: true };
  const existing = await pool.query<JobRow>("select * from axiomora.jobs where idempotency_key = $1", [v.idempotencyKey]);
  return { job: toJob(existing.rows[0]!), created: false };
}

/** Claims the next due job, or returns null when nothing is waiting. */
export async function claimNextJob(pool: Pool, workerId: string, types?: string[]): Promise<Job | null> {
  const { rows } = await pool.query<JobRow>(
    `update axiomora.jobs j
        set status = 'running', locked_at = now(), locked_by = $1,
            attempts = j.attempts + 1, updated_at = now()
      where j.id = (
        select id from axiomora.jobs
         where status = 'queued' and run_after <= now()
           and ($2::text[] is null or type = any($2::text[]))
         order by priority desc, run_after, created_at
         for update skip locked
         limit 1)
      returning j.*`,
    [workerId, types ?? null],
  );
  return rows[0] ? toJob(rows[0]) : null;
}

export async function updateJobProgress(pool: Pool, id: string, progress: number): Promise<void> {
  const value = Math.max(0, Math.min(100, Math.round(progress)));
  await pool.query("update axiomora.jobs set progress = $2, updated_at = now() where id = $1 and status = 'running'", [
    id,
    value,
  ]);
}

export async function completeJob(pool: Pool, id: string, result: Record<string, unknown>): Promise<void> {
  await pool.query(
    `update axiomora.jobs
        set status = 'succeeded', progress = 100, result = $2, last_error = null,
            locked_at = null, finished_at = now(), updated_at = now()
      where id = $1`,
    [id, JSON.stringify(result)],
  );
}

/**
 * Records a failure. The job goes back to the queue with a growing delay until
 * max_attempts is reached, then it is marked failed for good.
 * Returns the new status.
 */
export async function failJob(pool: Pool, id: string, error: unknown, retryable = true): Promise<JobStatus> {
  const { rows } = await pool.query<{ status: JobStatus }>(
    `update axiomora.jobs
        set status = case when $3 and attempts < max_attempts then 'queued' else 'failed' end,
            run_after = case when $3 and attempts < max_attempts
                             then now() + make_interval(secs => least(60 * power(2, greatest(attempts - 1, 0)), 3600))
                             else run_after end,
            finished_at = case when $3 and attempts < max_attempts then null else now() end,
            last_error = $2, locked_at = null, locked_by = null, updated_at = now()
      where id = $1
      returning status`,
    [id, shortError(error), retryable],
  );
  return rows[0]?.status ?? "failed";
}

/**
 * Puts back jobs whose runner disappeared (crash, Railway stop) for longer than staleMinutes.
 * Counts as a failed attempt so a job that always crashes the runner eventually stops.
 */
export async function recoverStaleJobs(pool: Pool, staleMinutes: number): Promise<number> {
  const { rowCount } = await pool.query(
    `update axiomora.jobs
        set status = case when attempts < max_attempts then 'queued' else 'failed' end,
            finished_at = case when attempts < max_attempts then null else now() end,
            last_error = 'Runner stopped before finishing (recovered automatically)',
            locked_at = null, locked_by = null, updated_at = now()
      where status = 'running' and locked_at < now() - make_interval(mins => $1)`,
    [staleMinutes],
  );
  return rowCount ?? 0;
}

export async function getJob(pool: Pool, id: string): Promise<Job | null> {
  const { rows } = await pool.query<JobRow>("select * from axiomora.jobs where id = $1", [id]);
  return rows[0] ? toJob(rows[0]) : null;
}

export async function listJobs(pool: Pool, opts: { status?: JobStatus; limit?: number } = {}): Promise<Job[]> {
  const { rows } = await pool.query<JobRow>(
    `select * from axiomora.jobs where ($1::text is null or status = $1)
      order by created_at desc limit $2`,
    [opts.status ?? null, Math.min(Math.max(opts.limit ?? 20, 1), 100)],
  );
  return rows.map(toJob);
}

export async function writeAudit(
  pool: Pool,
  entry: { actor: string; action: string; target?: string; detail?: Record<string, unknown> },
): Promise<void> {
  await pool.query("insert into axiomora.audit_log (actor, action, target, detail) values ($1, $2, $3, $4)", [
    entry.actor,
    entry.action,
    entry.target ?? null,
    JSON.stringify(entry.detail ?? {}),
  ]);
}
