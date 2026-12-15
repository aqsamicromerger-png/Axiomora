import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Env } from "../config/env.js";
import { probeVideo, renderTestVideo, validateVideo, YOUTUBE_1080P } from "../services/renderService.js";
import type { Job } from "./queue.js";

export type JobContext = {
  env: Env;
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
 * render_test: renders a short 1080p test video with FFmpeg, checks it with ffprobe and deletes it.
 * Proves FFmpeg works wherever the runner runs. (No storage step: the zero-cost plan keeps
 * finished videos on YouTube as private uploads instead of paid object storage.)
 */
export const renderTestHandler: JobHandler = async (job, ctx) => {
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
    return { renderMs, video: check };
  } finally {
    await rm(workDir, { recursive: true, force: true }); // always clean /tmp, even on failure
  }
};

export const handlers: Record<string, JobHandler> = {
  render_test: renderTestHandler,
};
