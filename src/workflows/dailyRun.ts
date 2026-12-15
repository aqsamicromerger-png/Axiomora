import type { Pool } from "../database/pool.js";
import { enqueueJob } from "../jobs/queue.js";

/** The calendar date (YYYY-MM-DD) in the channel's timezone, e.g. Asia/Karachi. */
export function localDate(timeZone: string, now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Creates today's run for a channel exactly once. Calling it again on the same day
 * (cron fires every 15 minutes) returns the existing run and creates no second job.
 */
export async function scheduleDailyRun(
  pool: Pool,
  channelId: string,
  runDate: string,
): Promise<{ created: boolean; runId: string; jobId: string | null }> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const inserted = await client.query<{ id: string }>(
      `insert into axiomora.daily_runs (channel_id, run_date) values ($1, $2)
       on conflict (channel_id, run_date) do nothing returning id`,
      [channelId, runDate],
    );
    if (!inserted.rows[0]) {
      await client.query("rollback");
      const { rows } = await pool.query<{ id: string; job_id: string | null }>(
        "select id, job_id from axiomora.daily_runs where channel_id = $1 and run_date = $2",
        [channelId, runDate],
      );
      return { created: false, runId: rows[0]!.id, jobId: rows[0]!.job_id };
    }
    await client.query("commit");
    const runId = inserted.rows[0].id;
    const { job } = await enqueueJob(pool, {
      type: "daily_pipeline",
      payload: { runId, channelId, runDate },
      idempotencyKey: `daily:${channelId}:${runDate}`,
    });
    await pool.query("update axiomora.daily_runs set job_id = $2, updated_at = now() where id = $1", [runId, job.id]);
    return { created: true, runId, jobId: job.id };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
