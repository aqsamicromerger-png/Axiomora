import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const run = promisify(execFile);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export type TtsConfig = {
  pythonPath: string;
  modelPath: string;
  voicesPath: string;
  voice: string;
  speed: number;
};

const outputSchema = z.object({
  items: z.array(z.object({ id: z.string(), file: z.string(), seconds: z.number().positive() })),
});
export type VoicedItem = z.infer<typeof outputSchema>["items"][number];

/**
 * Voices each item with Kokoro (free, runs locally, no API).
 * Calls scripts/tts/kokoro_tts.py so the heavy model stays in Python.
 */
export async function synthesize(
  cfg: TtsConfig,
  items: { id: string; text: string }[],
  outDir: string,
  timeoutMs = 30 * 60_000,
): Promise<VoicedItem[]> {
  const input = path.join(outDir, "tts-input.json");
  await writeFile(input, JSON.stringify({ voice: cfg.voice, speed: cfg.speed, items }), "utf8");
  const { stdout } = await run(
    cfg.pythonPath,
    [
      "-I",
      path.join(projectRoot, "scripts", "tts", "kokoro_tts.py"),
      "--model", cfg.modelPath,
      "--voices", cfg.voicesPath,
      "--input", input,
      "--out-dir", outDir,
    ],
    { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 },
  );
  const parsed = outputSchema.parse(JSON.parse(stdout));
  if (parsed.items.length !== items.length) throw new Error("Voice step returned the wrong number of clips");
  return parsed.items;
}
