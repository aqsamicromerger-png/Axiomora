import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { probeVideo, renderTestVideo, validateVideo, YOUTUBE_1080P } from "../src/services/renderService.js";

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const tools = { ffmpegPath: "ffmpeg", ffprobePath: "ffprobe" };
const rules = { ...YOUTUBE_1080P, minSeconds: 2.5, maxSeconds: 3.5 };

describe("validateVideo", () => {
  const good = { width: 1920, height: 1080, durationSeconds: 3, hasAudio: true, videoCodec: "h264", audioCodec: "aac", sizeBytes: 1000 };

  it("passes a correct video", () => {
    expect(validateVideo(good, rules)).toEqual([]);
  });

  it("lists every problem", () => {
    const problems = validateVideo({ ...good, width: 1280, height: 720, hasAudio: false, durationSeconds: 9, sizeBytes: 0 }, rules);
    expect(problems).toHaveLength(4);
    expect(problems.join(" ")).toMatch(/1280x720/);
  });
});

describe.skipIf(!hasFfmpeg)("real FFmpeg render (CPU)", () => {
  let dir = "";
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("renders a 1080p video with audio that passes validation", async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "axiomora-render-test-"));
    const file = await renderTestVideo(tools, dir, 3);
    const check = await probeVideo(tools, file);
    expect(check).toMatchObject({ width: 1920, height: 1080, hasAudio: true, videoCodec: "h264", audioCodec: "aac" });
    expect(validateVideo(check, rules)).toEqual([]);
  });
});
