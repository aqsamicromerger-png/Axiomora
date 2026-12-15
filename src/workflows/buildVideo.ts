import { mkdir } from "node:fs/promises";
import path from "node:path";
import { buildDescription, type VideoPackage } from "../content/videoPackage.js";
import { synthesize, type TtsConfig } from "../providers/kokoroTts.js";
import { prepareNarration } from "../services/narration.js";
import { probeVideo, validateVideo, YOUTUBE_1080P, type VideoCheck } from "../services/renderService.js";
import { concatScenes, renderScene, renderThumbnail, type RenderConfig } from "../services/videoRender.js";

export type BuildConfig = { tts: TtsConfig; render: RenderConfig; ffprobePath: string };

export type BuiltVideo = {
  videoFile: string;
  thumbnailFile: string;
  description: string;
  sceneStarts: Record<string, number>;
  check: VideoCheck;
  timings: { voiceMs: number; renderMs: number };
};

/**
 * package → voice (Kokoro) → one clip per scene (FFmpeg) → joined MP4 → checks → thumbnail.
 * Throws if the finished file fails the 1080p / audio / length checks.
 */
export async function buildVideo(
  cfg: BuildConfig,
  pkg: VideoPackage,
  workDir: string,
  onProgress: (percent: number) => Promise<void> = async () => undefined,
): Promise<BuiltVideo> {
  const voiceDir = path.join(workDir, "voice");
  const sceneDir = path.join(workDir, "scenes");
  await mkdir(voiceDir, { recursive: true });
  await mkdir(sceneDir, { recursive: true });

  let t = Date.now();
  const voiced = await synthesize(
    cfg.tts,
    pkg.scenes.map((s) => ({ id: s.id, text: prepareNarration(s.narration, pkg.pronunciations) })),
    voiceDir,
  );
  const voiceMs = Date.now() - t;
  await onProgress(35);

  t = Date.now();
  const files: string[] = [];
  const sceneStarts: Record<string, number> = {};
  let clock = 0;
  for (let i = 0; i < pkg.scenes.length; i++) {
    const v = voiced[i]!;
    const scene = await renderScene(cfg.render, pkg, i, { id: v.id, audioFile: v.file, audioSeconds: v.seconds }, sceneDir);
    sceneStarts[pkg.scenes[i]!.id] = clock;
    clock += scene.seconds;
    files.push(scene.file);
    await onProgress(35 + Math.round((50 * (i + 1)) / pkg.scenes.length));
  }
  const videoFile = path.join(workDir, `axiomora-${pkg.date}.mp4`);
  await concatScenes(cfg.render, files, sceneDir, videoFile);
  const renderMs = Date.now() - t;

  const check = await probeVideo({ ffmpegPath: cfg.render.ffmpegPath, ffprobePath: cfg.ffprobePath }, videoFile);
  const problems = validateVideo(check, { ...YOUTUBE_1080P, minSeconds: Math.max(clock - 1.5, 1), maxSeconds: clock + 1.5 });
  if (problems.length) throw new Error(`Rendered video failed checks: ${problems.join("; ")}`);

  const thumbnailFile = await renderThumbnail(cfg.render, pkg.thumbnailText, workDir);
  await onProgress(90);
  return { videoFile, thumbnailFile, description: buildDescription(pkg, sceneStarts), sceneStarts, check, timings: { voiceMs, renderMs } };
}
