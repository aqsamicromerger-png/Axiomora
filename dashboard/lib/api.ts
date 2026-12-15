import "server-only";
import type { DashboardConfig } from "./config";

export type Video = {
  runDate: string;
  status: "uploading" | "uploaded" | "scheduled" | "published" | "failed";
  youtubeVideoId: string | null;
  youtubeUrl: string | null;
  title: string;
  privacyStatus: string | null;
  publishAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  lastError: string | null;
};

export type VideosResponse = { videos: Video[]; publishTime: string; timeZone: string; autoPublish: boolean };

async function call(cfg: DashboardConfig, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(new URL(path, cfg.AXIOMORA_API_URL), {
    ...init,
    cache: "no-store",
    // Railway Free sleeps when idle; the first request can take a few seconds to wake it
    signal: AbortSignal.timeout(25_000),
    headers: { Authorization: `Bearer ${cfg.AXIOMORA_API_TOKEN}`, "content-type": "application/json" },
  });
}

export async function fetchVideos(cfg: DashboardConfig): Promise<VideosResponse> {
  const res = await call(cfg, "/api/videos?limit=30");
  if (!res.ok) throw new Error(`The AXIOMORA API answered ${res.status}`);
  return (await res.json()) as VideosResponse;
}

export async function approveVideo(cfg: DashboardConfig, date: string): Promise<{ ok: boolean; message: string }> {
  const res = await call(cfg, `/api/videos/${encodeURIComponent(date)}/approve`, {
    method: "POST",
    body: JSON.stringify({ confirm: true, approvedBy: "aqsa" }),
  });
  const body = (await res.json().catch(() => ({}))) as { message?: string; video?: Video };
  if (!res.ok) return { ok: false, message: body.message ?? `Approval failed (${res.status})` };
  return { ok: true, message: `Scheduled for ${body.video?.publishAt ?? "the publish time"}` };
}
