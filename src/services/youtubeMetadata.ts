/**
 * Cleans metadata so YouTube accepts it. YouTube rejects "<" and ">" in titles and
 * descriptions (invalidTitle / invalidDescription), limits titles to 100 characters,
 * descriptions to 5000 bytes and the combined tag length to 500 characters.
 */
const ANGLE = /[<>]/g;

export function cleanTitle(title: string): string {
  return title.replace(ANGLE, "").replace(/\s+/g, " ").trim().slice(0, 100);
}

export function cleanDescription(text: string): string {
  let out = text.replace(ANGLE, "");
  // 5000 BYTES, not characters: Urdu/emoji take several bytes each
  while (Buffer.byteLength(out, "utf8") > 5000) out = out.slice(0, -1);
  return out;
}

/** YouTube counts a tag with a space as its length + 2 (it adds quotes), plus commas between tags. */
export function cleanTags(tags: string[]): string[] {
  const out: string[] = [];
  let total = 0;
  for (const raw of tags) {
    const tag = raw.replace(ANGLE, "").replace(/,/g, " ").replace(/\s+/g, " ").trim();
    if (!tag || out.some((t) => t.toLowerCase() === tag.toLowerCase())) continue;
    const cost = tag.length + (tag.includes(" ") ? 2 : 0) + (out.length ? 1 : 0);
    if (total + cost > 500) break;
    out.push(tag);
    total += cost;
  }
  return out;
}
