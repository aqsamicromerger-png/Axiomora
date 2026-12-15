import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Env } from "../config/env.js";
import type { ObjectStorage } from "../providers/r2Storage.js";
import { probeVideo, renderTestVideo, validateVideo, YOUTUBE_1080P } from "../services/renderService.js";
import type { Job } from "./queue.js";

export type JobContext = {
  env: Env;
  storage: ObjectStorage | null;
  reportProgress(percent: number): Promise<void>;
};

/** A handler returns the job result, or throws. Throw NonRetryableError for errors a retry can't fix. */
export type JobHandler = (job: Job, ctx: JobContext) => Promise<Record<string, unknown>>;

export class NonRetryableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NonRetryableError";
  }
}

/**
 * render_test: renders a 5-second 1080p test video with FFmpeg, checks it with ffprobe,
 * uploads it to R2 and confirms the upload. Proves the whole render → storage path on Railway.
 */
export const renderTestHandler: JobHandler = async (job, ctx) => {
  if (!ctx.storage) throw new NonRetryableError("R2 storage is not configured (R2_* variables missing)");
  const seconds = typeof job.payload.seconds === "number" ? Math.min(Math.max(job.payload.seconds, 1), 30) : 5;
  const workDir = await mkdtemp(path.join(os.tmpdir(), `axiomora-${job.id.slice(0, 8)}-`));
  try {
    const tools = { ffmpegPath: ctx.env.FFMPEG_PATH, ffprobePath: ctx.env.FFPROBE_PATH };
    const started = Date.now();
    const file = await renderTestVideo(tools, workDir, seconds);
    const renderMs = Date.now() - started;
    await ctx.reportProgress(60);

    const check = await probeVideo(tools, file);
    const problems = validateVideo(check, { ...YOUTUBE_1080P, minSeconds: seconds - 0.5, maxSeconds: seconds + 0.5 });
    if (problems.length) throw new NonRetryableError(`Render validation failed: ${problems.join("; ")}`);
    await ctx.reportProgress(75);

    const key = `test-renders/${job.id}.mp4`;
    await ctx.storage.putFile(key, file, "video/mp4");
    const stored = await ctx.storage.headObject(key);
    if (!stored || stored.sizeBytes !== check.sizeBytes) {
      throw new Error(`Upload check failed: expected ${check.sizeBytes} bytes in R2, found ${stored?.sizeBytes ?? "nothing"}`);
    }
    return { storageKey: key, bucket: ctx.storage.bucket, renderMs, video: check };
  } finally {
    await rm(workDir, { recursive: true, force: true }); // always clean /tmp, even on failure
  }
};

export const handlers: Record<string, JobHandler> = {
  render_test: renderTestHandler,
};
