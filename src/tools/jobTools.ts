import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Pool } from "../database/pool.js";
import { enqueueJob, getJob, listJobs, writeAudit, type Job } from "../jobs/queue.js";

export type PoolGetter = () => Pool | null;

const jobShape = z.object({
  id: z.string(),
  type: z.string(),
  status: z.enum(["queued", "running", "succeeded", "failed", "cancelled"]),
  attempts: z.number(),
  maxAttempts: z.number(),
  progress: z.number(),
  lastError: z.string().nullable(),
  result: z.record(z.string(), z.unknown()).nullable(),
  runAfter: z.string(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
});

type JobView = z.infer<typeof jobShape>;

function view(job: Job): JobView {
  const { id, type, status, attempts, maxAttempts, progress, lastError, result, runAfter, createdAt, finishedAt } = job;
  return { id, type, status, attempts, maxAttempts, progress, lastError, result, runAfter, createdAt, finishedAt };
}

const NO_DB =
  "The job queue needs a PostgreSQL DATABASE_URL. It is not configured on this server (see docs/DEPLOYMENT.md).";

function failure(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

/** Tools to start a test render and to see job progress. They never touch YouTube. */
export function registerJobTools(server: McpServer, getPool: PoolGetter): void {
  server.registerTool(
    "render_test_enqueue",
    {
      title: "Queue a test render",
      description:
        "Queues a short 1080p FFmpeg test render that the background runner renders, checks and deletes. " +
        "Use it to check that rendering works. It does not upload or publish anything.",
      inputSchema: { seconds: z.number().int().min(1).max(30).default(5).describe("Length of the test video") },
      outputSchema: { job: jobShape, created: z.boolean() },
    },
    async ({ seconds }) => {
      const pool = getPool();
      if (!pool) return failure(NO_DB);
      try {
        const { job, created } = await enqueueJob(pool, { type: "render_test", payload: { seconds }, maxAttempts: 2 });
        await writeAudit(pool, { actor: "mcp", action: "job.enqueue", target: job.id, detail: { type: job.type } });
        const out = { job: view(job), created };
        return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out };
      } catch (error) {
        return failure(`render_test_enqueue failed: ${errorText(error)}`);
      }
    },
  );

  server.registerTool(
    "jobs_list",
    {
      title: "List background jobs",
      description: "Lists the most recent background jobs with status, progress, errors and results. Read-only.",
      inputSchema: {
        status: z.enum(["queued", "running", "succeeded", "failed", "cancelled"]).optional(),
        limit: z.number().int().min(1).max(100).default(20),
      },
      outputSchema: { jobs: z.array(jobShape) },
      annotations: { readOnlyHint: true },
    },
    async ({ status, limit }) => {
      const pool = getPool();
      if (!pool) return failure(NO_DB);
      try {
        const out = { jobs: (await listJobs(pool, { status, limit })).map(view) };
        return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out };
      } catch (error) {
        return failure(`jobs_list failed: ${errorText(error)}`);
      }
    },
  );

  server.registerTool(
    "job_status",
    {
      title: "Get one job",
      description: "Shows one background job by id. Read-only.",
      inputSchema: { id: z.uuid() },
      outputSchema: { job: jobShape },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => {
      const pool = getPool();
      if (!pool) return failure(NO_DB);
      try {
        const job = await getJob(pool, id);
        if (!job) return failure(`No job with id ${id}`);
        const out = { job: view(job) };
        return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out };
      } catch (error) {
        return failure(`job_status failed: ${errorText(error)}`);
      }
    },
  );
}
