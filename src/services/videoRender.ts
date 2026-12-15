import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { VideoPackage } from "../content/videoPackage.js";
import { splitCaptions } from "./narration.js";
import { BRAND, layoutSlide, type TextItem } from "./slideLayout.js";

const run = promisify(execFile);

export type RenderConfig = {
  ffmpegPath: string;
  fontRegular: string;
  fontBold: string;
  fontItalic: string;
  /** Silence added after each scene, in seconds. */
  scenePause: number;
  threads: number;
};

export type VoicedScene = { id: string; audioFile: string; audioSeconds: number };

/** ffmpeg filter-graph escaping for a value inside a filter option. */
export function escapeFilterValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/:/g, "\\:").replace(/,/g, "\\,");
}

function fontFor(cfg: RenderConfig, w: TextItem["weight"]): string {
  return w === "bold" ? cfg.fontBold : w === "italic" ? cfg.fontItalic : cfg.fontRegular;
}

/** Builds the drawtext chain. Each line's text is written to its own file, so no text escaping is needed. */
async function drawtextFilters(cfg: RenderConfig, items: TextItem[], dir: string, prefix: string): Promise<string[]> {
  const filters: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    const file = path.join(dir, `${prefix}-line${i}.txt`);
    await writeFile(file, it.text, "utf8");
    const x = it.x === "center" ? "(w-text_w)/2" : String(it.x);
    const fade = `if(lt(t\\,${it.appearAt.toFixed(2)})\\,0\\,min(1\\,(t-${it.appearAt.toFixed(2)})/0.5))`;
    filters.push(
      `drawtext=fontfile='${escapeFilterValue(fontFor(cfg, it.weight))}':textfile='${escapeFilterValue(file)}':` +
        `fontsize=${it.size}:fontcolor=${it.color}:x=${x}:y=${it.y}:alpha='${fade}'`,
    );
  }
  return filters;
}

function assTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

/**
 * Caption file for one scene. Cue timing is spread by character count across the voice clip;
 * Kokoro reads at an even pace, so this stays close to the speech.
 */
export function buildAss(narration: string, audioSeconds: number, fontName = "Inter"): string {
  const cues = splitCaptions(narration);
  const total = cues.reduce((n, c) => n + c.length, 0) || 1;
  let t = 0;
  const events = cues.map((c) => {
    const d = (c.length / total) * audioSeconds;
    const line = `Dialogue: 0,${assTime(t)},${assTime(t + d)},Cap,,0,0,0,,${c.replace(/[{}\\]/g, "")}`;
    t += d;
    return line;
  });
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1920",
    "PlayResY: 1080",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Cap,${fontName},46,&H00FFFFFF,&H00FFFFFF,&H00000000,&H99000000,0,0,0,0,100,100,0,0,3,14,0,2,200,200,56,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    "",
  ].join("\n");
}

/** Renders one scene: moving brand gradient + slide text + captions + the voice clip. */
export async function renderScene(
  cfg: RenderConfig,
  pkg: VideoPackage,
  sceneIndex: number,
  voiced: VoicedScene,
  dir: string,
): Promise<{ file: string; seconds: number }> {
  const scene = pkg.scenes[sceneIndex]!;
  const seconds = Number((voiced.audioSeconds + cfg.scenePause).toFixed(3));
  const source = scene.slide.kind === "stat" ? pkg.sources[scene.slide.sourceIndex] : undefined;
  const items = layoutSlide(scene.slide, seconds, source ? source.publisher ?? source.title : undefined);
  const texts = await drawtextFilters(cfg, items, dir, scene.id);
  const assFile = path.join(dir, `${scene.id}.ass`);
  await writeFile(assFile, buildAss(scene.narration, voiced.audioSeconds), "utf8");
  const fontsDir = path.dirname(cfg.fontRegular);
  const out = path.join(dir, `scene-${String(sceneIndex).padStart(3, "0")}.mp4`);

  const video = [
    `[0:v]format=yuv420p`,
    ...texts,
    `subtitles='${escapeFilterValue(assFile)}':fontsdir='${escapeFilterValue(fontsDir)}'`,
    `fade=t=in:st=0:d=0.3,fade=t=out:st=${Math.max(seconds - 0.3, 0).toFixed(3)}:d=0.3[v]`,
  ].join(",");
  const audio = `[1:a]aresample=48000,apad=whole_dur=${seconds}[a]`;

  await run(
    cfg.ffmpegPath,
    [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i",
      `gradients=s=1920x1080:r=30:c0=${BRAND.background[0]}:c1=${BRAND.background[1]}:x0=0:y0=0:x1=1920:y1=1080:speed=0.004:duration=${seconds}`,
      "-i", voiced.audioFile,
      "-filter_complex", `${video};${audio}`,
      "-map", "[v]", "-map", "[a]",
      "-t", String(seconds),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-r", "30",
      "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
      "-threads", String(cfg.threads),
      out,
    ],
    { timeout: 20 * 60_000, maxBuffer: 4 * 1024 * 1024 },
  );
  return { file: out, seconds };
}

/** Joins the scene files without re-encoding (they share the same settings). */
export async function concatScenes(cfg: RenderConfig, files: string[], dir: string, outFile: string): Promise<void> {
  const list = path.join(dir, "scenes.txt");
  await writeFile(list, files.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  await run(
    cfg.ffmpegPath,
    ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", outFile],
    { timeout: 10 * 60_000, maxBuffer: 1024 * 1024 },
  );
}

/** 1280x720 thumbnail: brand gradient, big text, brand mark. */
export async function renderThumbnail(cfg: RenderConfig, text: string, dir: string): Promise<string> {
  const lines = text.toUpperCase().split(/\s+/).reduce<string[]>((acc, w) => {
    const last = acc[acc.length - 1];
    if (last && (last + " " + w).length <= 14) acc[acc.length - 1] = `${last} ${w}`;
    else acc.push(w);
    return acc;
  }, []).slice(0, 3);
  const size = lines.length >= 3 ? 120 : 150;
  const top = 360 - (lines.length * (size + 10)) / 2;
  const items: TextItem[] = lines.map((t, i) => ({ text: t, x: "center", y: top + i * (size + 10), size, weight: "bold", color: i === lines.length - 1 ? BRAND.accent : BRAND.text, appearAt: 0 }));
  items.push({ text: "AXIOMORA", x: 40, y: 30, size: 40, weight: "bold", color: BRAND.muted, appearAt: 0 });
  const filters = (await drawtextFilters(cfg, items, dir, "thumb")).map((f) => f.replace(/:alpha='[^']*'/, ""));
  const out = path.join(dir, "thumbnail.png");
  await run(
    cfg.ffmpegPath,
    [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "lavfi", "-i", `gradients=s=1280x720:c0=${BRAND.background[0]}:c1=${BRAND.background[1]}:x0=0:y0=0:x1=1280:y1=720:duration=1`,
      "-vf", filters.join(","),
      "-frames:v", "1", out,
    ],
    { timeout: 60_000, maxBuffer: 1024 * 1024 },
  );
  return out;
}
