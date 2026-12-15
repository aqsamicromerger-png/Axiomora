import "server-only";
import { z } from "zod";

/** Server-side settings from Vercel → Settings → Environment Variables. Never sent to the browser. */
const schema = z.object({
  AXIOMORA_API_URL: z.url(),
  AXIOMORA_API_TOKEN: z.string().min(32),
  DASHBOARD_PASSWORD_SHA256: z.string().regex(/^[0-9a-f]{64}$/),
  DASHBOARD_SESSION_SECRET: z.string().min(32),
});

export type DashboardConfig = z.infer<typeof schema>;

export function getConfig(): { ok: true; config: DashboardConfig } | { ok: false; missing: string[] } {
  const parsed = schema.safeParse(process.env);
  if (parsed.success) return { ok: true, config: parsed.data };
  // Names only, never values
  return { ok: false, missing: [...new Set(parsed.error.issues.map((i) => String(i.path[0])))] };
}
