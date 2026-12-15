/**
 * Text clean-up before the voice reads it.
 * - Applies the package's pronunciation list (whole words, case-insensitive).
 * - Expands a few symbols the voice tends to read badly.
 */
export function prepareNarration(text: string, pronunciations: Record<string, string>): string {
  let out = text.replace(/\s+/g, " ").trim();
  for (const [word, spoken] of Object.entries(pronunciations)) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, "gi"), spoken);
  }
  return out
    .replace(/&/g, " and ")
    .replace(/(\d)\s?%/g, "$1 percent")
    .replace(/\s+/g, " ")
    .trim();
}

/** Splits narration into short caption lines (max ~42 characters, up to 2 lines per cue). */
export function splitCaptions(text: string, maxChars = 42): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars && line) {
      lines.push(line);
      line = w;
    } else line = (line + " " + w).trim();
    if (/[.!?]$/.test(w) && line.length >= 12) {
      lines.push(line);
      line = "";
    }
  }
  if (line) lines.push(line);
  return lines;
}
