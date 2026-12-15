import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export type RenderTools = { ffmpegPath: string; ffprobePath: string };

export type VideoCheck = {
  width: number;
  height: number;
  durationSeconds: number;
  hasAudio: boolean;
  videoCodec: string;
  audioCodec: string | null;
  sizeBytes: number;
};

export type ValidationRules = {
  width: number;
  height: number;
  minSeconds: number;
  maxSeconds: number;
  requireAudio: boolean;
  maxBytes: number;
};

/** YouTube long-form defaults: 1920x1080, with audio, under 2 GB. */
export const YOUTUBE_1080P: Omit<ValidationRules, "minSeconds" | "maxSeconds"> = {
  width: 1920,
  height: 1080,
  requireAudio: true,
  maxBytes: 2 * 1024 ** 3,
};

/**
 * Renders a short CPU-only test video (colour bars + a tone) to prove FFmpeg works
 * on the server. Real videos will use the same encoder settings.
 */
export async function renderTestVideo(
  tools: RenderTools,
  outDir: string,
  seconds = 5,
  timeoutMs = 120_000,
): Promise<string> {
  const out = path.join(outDir, "axiomora-test-render.mp4");
  await run(
    tools.ffmpegPath,
    [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=30",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
      "-t", String(seconds),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k",
      "-movflags", "+faststart",
      "-threads", "2",
      out,
    ],
    { timeout: timeoutMs, maxBuffer: 1024 * 1024 },
  );
  return out;
}

/** Reads the real properties of a video file with ffprobe. */
export async function probeVideo(tools: RenderTools, file: string): Promise<VideoCheck> {
  const { stdout } = await run(
    tools.ffprobePath,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
    { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 },
  );
  const data = JSON.parse(stdout) as {
    streams: { codec_type: string; codec_name: string; width?: number; height?: number }[];
    format: { duration?: string };
  };
  const video = data.streams.find((s) => s.codec_type === "video");
  const audio = data.streams.find((s) => s.codec_type === "audio");
  if (!video) throw new Error("The file has no video stream");
  return {
    width: video.width ?? 0,
    height: video.height ?? 0,
    durationSeconds: Number(data.format.duration ?? 0),
    hasAudio: !!audio,
    videoCodec: video.codec_name,
    audioCodec: audio?.codec_name ?? null,
    sizeBytes: (await stat(file)).size,
  };
}

/** Returns a list of problems; an empty list means the video passed. */
export function validateVideo(check: VideoCheck, rules: ValidationRules): string[] {
  const problems: string[] = [];
  if (check.width !== rules.width || check.height !== rules.height) {
    problems.push(`resolution is ${check.width}x${check.height}, expected ${rules.width}x${rules.height}`);
  }
  if (check.durationSeconds < rules.minSeconds || check.durationSeconds > rules.maxSeconds) {
    problems.push(`duration is ${check.durationSeconds.toFixed(2)} s, expected ${rules.minSeconds}–${rules.maxSeconds} s`);
  }
  if (rules.requireAudio && !check.hasAudio) problems.push("there is no audio track");
  if (check.sizeBytes <= 0) problems.push("the file is empty");
  if (check.sizeBytes > rules.maxBytes) problems.push(`file is ${check.sizeBytes} bytes, limit is ${rules.maxBytes}`);
  return problems;
}
