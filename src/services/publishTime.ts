/**
 * Turns "publish at 17:00 Asia/Karachi on 2026-12-16" into the UTC instant YouTube expects.
 * Works for any IANA timezone, including ones with daylight saving time.
 */
function offsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!d || !t) throw new Error("date must be YYYY-MM-DD and time HH:MM (24-hour)");
  const naive = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  // Two passes handle the rare case where the offset changes near the target time
  let guess = naive - offsetMinutes(timeZone, new Date(naive)) * 60000;
  guess = naive - offsetMinutes(timeZone, new Date(guess)) * 60000;
  return new Date(guess);
}

/** YouTube needs publishAt in the future; we keep a safety margin so the update never races the clock. */
export const MIN_LEAD_MINUTES = 10;

export type PublishSlot = { publishAt: string } | { error: string };

export function publishSlotFor(date: string, time: string, timeZone: string, now: Date = new Date()): PublishSlot {
  const at = zonedTimeToUtc(date, time, timeZone);
  if (at.getTime() - now.getTime() < MIN_LEAD_MINUTES * 60000) {
    return {
      error: `The publish time ${date} ${time} (${timeZone}) has passed or is less than ${MIN_LEAD_MINUTES} minutes away. Approve with a later date or time.`,
    };
  }
  return { publishAt: at.toISOString() };
}
