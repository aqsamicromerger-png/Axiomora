import type { Slide } from "../content/videoPackage.js";

/** One line of text to draw on a 1920x1080 frame. */
export type TextItem = {
  text: string;
  x: number | "center";
  y: number;
  size: number;
  weight: "regular" | "bold" | "italic";
  color: string;
  /** Seconds after the scene starts when this line fades in. */
  appearAt: number;
};

export const BRAND = {
  background: ["0x0B1020", "0x1E2A78"] as const,
  text: "0xF8FAFC",
  accent: "0x22D3EE",
  muted: "0x94A3B8",
};

/** Word-wraps text to at most maxChars per line. */
export function wrap(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && (line + " " + word).length > maxChars) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Turns a slide description into positioned text lines.
 * List items appear one after another, spread over the first 60 % of the scene.
 */
export function layoutSlide(slide: Slide, sceneSeconds: number, sourceLabel?: string): TextItem[] {
  const items: TextItem[] = [];
  const stagger = (i: number, n: number) => 0.3 + (i * Math.max(sceneSeconds * 0.6, 1)) / Math.max(n, 1);

  switch (slide.kind) {
    case "title": {
      const lines = wrap(slide.heading, 24);
      const top = 540 - (lines.length * 120) / 2 - (slide.subheading ? 50 : 0);
      lines.forEach((t, i) => items.push({ text: t, x: "center", y: top + i * 120, size: 104, weight: "bold", color: BRAND.text, appearAt: 0.2 }));
      if (slide.subheading) {
        wrap(slide.subheading, 48).forEach((t, i) =>
          items.push({ text: t, x: "center", y: top + lines.length * 120 + 30 + i * 64, size: 50, weight: "regular", color: BRAND.accent, appearAt: 0.8 }),
        );
      }
      break;
    }
    case "bullets":
    case "steps": {
      const list = slide.kind === "bullets" ? slide.bullets : slide.steps;
      items.push({ text: slide.heading, x: 140, y: 150, size: 76, weight: "bold", color: BRAND.text, appearAt: 0.2 });
      let y = 330;
      list.forEach((entry, i) => {
        const marker = slide.kind === "steps" ? `${i + 1}.` : "•";
        wrap(entry, 44).forEach((t, j) => {
          items.push({ text: j === 0 ? `${marker}  ${t}` : `    ${t}`, x: 160, y, size: 54, weight: "regular", color: j === 0 ? BRAND.text : BRAND.text, appearAt: stagger(i, list.length) });
          y += 72;
        });
        y += 28;
      });
      break;
    }
    case "stat": {
      items.push({ text: slide.value, x: "center", y: 300, size: 220, weight: "bold", color: BRAND.accent, appearAt: 0.2 });
      wrap(slide.label, 44).forEach((t, i) => items.push({ text: t, x: "center", y: 600 + i * 70, size: 56, weight: "regular", color: BRAND.text, appearAt: 0.7 }));
      if (sourceLabel) items.push({ text: `Source: ${sourceLabel}`.slice(0, 90), x: "center", y: 840, size: 32, weight: "regular", color: BRAND.muted, appearAt: 0.7 });
      break;
    }
    case "quote": {
      const lines = wrap(`“${slide.text}”`, 38);
      const top = 520 - (lines.length * 84) / 2;
      lines.forEach((t, i) => items.push({ text: t, x: "center", y: top + i * 84, size: 64, weight: "italic", color: BRAND.text, appearAt: 0.2 }));
      if (slide.attribution) {
        items.push({ text: `— ${slide.attribution}`, x: "center", y: top + lines.length * 84 + 40, size: 44, weight: "regular", color: BRAND.accent, appearAt: 0.8 });
      }
      break;
    }
  }
  // Small brand mark on every slide.
  items.push({ text: "AXIOMORA", x: 60, y: 40, size: 30, weight: "bold", color: BRAND.muted, appearAt: 0 });
  return items;
}
