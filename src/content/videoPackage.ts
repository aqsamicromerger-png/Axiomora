import { z } from "zod";

/**
 * The "video package": everything Claude writes for one day's video.
 * The daily Claude task saves it as content/<YYYY-MM-DD>/package.json on the `content` branch;
 * the renderer refuses to start unless it passes this schema.
 */

const httpsUrl = z.url({ protocol: /^https?$/, message: "must be a full http(s) URL" });

export const sourceSchema = z.object({
  title: z.string().min(3).max(200),
  url: httpsUrl,
  publisher: z.string().max(120).optional(),
});

export const slideSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("title"), heading: z.string().min(1).max(60), subheading: z.string().max(90).optional() }),
  z.object({
    kind: z.literal("bullets"),
    heading: z.string().min(1).max(60),
    bullets: z.array(z.string().min(1).max(70)).min(1).max(5),
  }),
  z.object({ kind: z.literal("stat"), value: z.string().min(1).max(14), label: z.string().min(1).max(80), sourceIndex: z.number().int().min(0) }),
  z.object({ kind: z.literal("quote"), text: z.string().min(1).max(160), attribution: z.string().max(80).optional() }),
  z.object({
    kind: z.literal("steps"),
    heading: z.string().min(1).max(60),
    steps: z.array(z.string().min(1).max(60)).min(2).max(5),
  }),
]);
export type Slide = z.infer<typeof slideSchema>;

export const sceneSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  /** Exactly what the narrator says in this scene (English). */
  narration: z.string().min(10).max(1500),
  slide: slideSchema,
});
export type Scene = z.infer<typeof sceneSchema>;

export const chapterSchema = z.object({ sceneId: z.string(), title: z.string().min(1).max(60) });

export const videoPackageSchema = z
  .object({
    version: z.literal(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD (Asia/Karachi date)"),
    topic: z.string().min(5).max(200),
    /** Every factual claim must be backed by one of these. */
    sources: z.array(sourceSchema).min(2).max(20),
    title: z.string().min(10).max(100),
    description: z.string().min(100).max(4800),
    tags: z.array(z.string().min(2).max(40)).min(5).max(15),
    thumbnailText: z.string().min(2).max(40),
    scenes: z.array(sceneSchema).min(4).max(40),
    chapters: z.array(chapterSchema).min(3).max(20),
    /** Words the voice should say differently, e.g. { "AXIOMORA": "axee-oh-MORE-ah" }. */
    pronunciations: z.record(z.string().min(1).max(40), z.string().min(1).max(80)).default({}),
    /** Must be true when the video contains realistic AI-generated or altered content (YouTube disclosure). */
    containsSyntheticMedia: z.boolean(),
    categoryId: z.string().regex(/^\d{1,3}$/).default("27"), // 27 = Education
    language: z.literal("en").default("en"),
  })
  .superRefine((pkg, ctx) => {
    const ids = new Set<string>();
    pkg.scenes.forEach((s, i) => {
      if (ids.has(s.id)) ctx.addIssue({ code: "custom", path: ["scenes", i, "id"], message: `duplicate scene id ${s.id}` });
      ids.add(s.id);
      if (s.slide.kind === "stat" && s.slide.sourceIndex >= pkg.sources.length) {
        ctx.addIssue({ code: "custom", path: ["scenes", i, "slide", "sourceIndex"], message: "points to a source that does not exist" });
      }
    });
    if (pkg.chapters[0]?.sceneId !== pkg.scenes[0]?.id) {
      ctx.addIssue({ code: "custom", path: ["chapters", 0], message: "YouTube chapters must start with the first scene (0:00)" });
    }
    pkg.chapters.forEach((c, i) => {
      if (!ids.has(c.sceneId)) ctx.addIssue({ code: "custom", path: ["chapters", i, "sceneId"], message: `unknown scene ${c.sceneId}` });
    });
    const words = pkg.scenes.reduce((n, s) => n + s.narration.split(/\s+/).filter(Boolean).length, 0);
    if (words < 150 || words > 2000) {
      ctx.addIssue({ code: "custom", path: ["scenes"], message: `narration is ${words} words; expected 150–2000 (about 1–13 minutes)` });
    }
  });

export type VideoPackage = z.infer<typeof videoPackageSchema>;

export class PackageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PackageError";
  }
}

/** Parses and validates a package; the error lists every problem with its path. */
export function parseVideoPackage(raw: unknown): VideoPackage {
  const result = videoPackageSchema.safeParse(raw);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`);
  throw new PackageError(`Invalid video package:\n${lines.join("\n")}`);
}

/** "Chapters" block for the description, from real scene start times (seconds). */
export function formatChapters(pkg: VideoPackage, sceneStarts: Record<string, number>): string {
  return pkg.chapters
    .map((c) => {
      const t = Math.floor(sceneStarts[c.sceneId] ?? 0);
      const mm = Math.floor(t / 60);
      const ss = String(t % 60).padStart(2, "0");
      return `${mm}:${ss} ${c.title}`;
    })
    .join("\n");
}

/** Final YouTube description: Claude's text, chapters and sources (always listed). */
export function buildDescription(pkg: VideoPackage, sceneStarts: Record<string, number>): string {
  const sources = pkg.sources.map((s, i) => `${i + 1}. ${s.title}: ${s.url}`).join("\n");
  const text = `${pkg.description.trim()}\n\nChapters\n${formatChapters(pkg, sceneStarts)}\n\nSources\n${sources}\n\nNarration voice: AI text-to-speech (Kokoro).`;
  return text.slice(0, 5000);
}
