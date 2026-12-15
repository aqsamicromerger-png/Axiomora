import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { parseVideoPackage } from "../src/content/videoPackage.js";
import { buildVideo } from "../src/workflows/buildVideo.js";

/** Runs only where the free Kokoro model files and a Python with kokoro-onnx are available (CI installs them). */
const model = process.env.TEST_KOKORO_MODEL;
const voices = process.env.TEST_KOKORO_VOICES;
const python = process.env.TEST_KOKORO_PYTHON ?? "python3";
const fonts = process.env.TEST_FONT_DIR ?? "/usr/share/fonts/opentype/inter";
const ready = !!model && !!voices && existsSync(model) && existsSync(path.join(fonts, "Inter-Regular.otf"));

describe.skipIf(!ready)("full video build (real voice + FFmpeg)", () => {
  let dir = "";
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("turns the sample package into a checked 1080p video and a thumbnail", async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "axiomora-build-"));
    const pkg = parseVideoPackage(JSON.parse(readFileSync(new URL("./fixtures/sample-package.json", import.meta.url), "utf8")));
    const progress: number[] = [];
    const out = await buildVideo(
      {
        tts: { pythonPath: python, modelPath: model!, voicesPath: voices!, voice: "af_heart", speed: 1 },
        render: {
          ffmpegPath: "ffmpeg",
          fontRegular: path.join(fonts, "Inter-Regular.otf"),
          fontBold: path.join(fonts, "Inter-Bold.otf"),
          fontItalic: path.join(fonts, "Inter-Italic.otf"),
          scenePause: 0.6,
          threads: 2,
        },
        ffprobePath: "ffprobe",
      },
      pkg,
      dir,
      async (p) => void progress.push(p),
    );
    expect(out.check).toMatchObject({ width: 1920, height: 1080, hasAudio: true });
    expect(out.check.durationSeconds).toBeGreaterThan(30);
    expect(existsSync(out.thumbnailFile)).toBe(true);
    expect(Object.keys(out.sceneStarts)).toEqual(pkg.scenes.map((s) => s.id));
    expect(progress.at(-1)).toBe(90);
  }, 600_000);
});
