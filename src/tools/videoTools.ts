import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { listVideos, type VideoRecord } from "../database/videoStore.js";
import { approveAndSchedule, type PublishDeps } from "../workflows/youtubePublish.js";
import type { PoolGetter } from "./jobTools.js";

/** Builds the YouTube dependencies (signed-in client + channel). Throws when YouTube is not configured. */
export type PublisherGetter = () => Promise<PublishDeps>;

export type VideoToolSettings = { channelId?: string; publishTime: string; timeZone: string };

const videoShape = z.object({
  runDate: z.string(),
  status: z.enum(["uploading", "uploaded", "scheduled", "published", "failed"]),
  youtubeVideoId: z.string().nullable(),
  youtubeUrl: z.string().nullable(),
  title: z.string(),
  privacyStatus: z.string().nullable(),
  publishAt: z.string().nullable(),
  approvedBy: z.string().nullable(),
  approvedAt: z.string().nullable(),
  lastError: z.string().nullable(),
});

export function videoView(v: VideoRecord): z.infer<typeof videoShape> {
  return {
    runDate: v.runDate,
    status: v.status,
    youtubeVideoId: v.youtubeVideoId,
    youtubeUrl: v.youtubeVideoId ? `https://studio.youtube.com/video/${v.youtubeVideoId}/edit` : null,
    title: v.title,
    privacyStatus: v.privacyStatus,
    publishAt: v.publishAt,
    approvedBy: v.approvedBy,
    approvedAt: v.approvedAt,
    lastError: v.lastError,
  };
}

const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Unknown error");

export function registerVideoTools(
  server: McpServer,
  getPool: PoolGetter,
  getPublisher: PublisherGetter | null,
  settings: VideoToolSettings,
): void {
  server.registerTool(
    "videos_list",
    {
      title: "List daily videos",
      description:
        "Lists AXIOMORA's daily videos (newest first) with upload status, privacy, scheduled publish time and approval. " +
        "Read-only: reads the database, not YouTube.",
      inputSchema: { limit: z.number().int().min(1).max(60).default(14) },
      outputSchema: { videos: z.array(videoShape) },
      annotations: { readOnlyHint: true },
    },
    async ({ limit }) => {
      const pool = getPool();
      if (!pool) return fail("The video list needs a PostgreSQL DATABASE_URL on this server.");
      if (!settings.channelId) return fail("YOUTUBE_CHANNEL_ID is not set on this server.");
      try {
        const out = { videos: (await listVideos(pool, settings.channelId, limit)).map(videoView) };
        return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out };
      } catch (error) {
        return fail(`videos_list failed: ${errorText(error)}`);
      }
    },
  );

  server.registerTool(
    "video_approve",
    {
      title: "Approve a daily video for publishing",
      description:
        `SENSITIVE: schedules the day's PRIVATE video to become PUBLIC at ${settings.publishTime} (${settings.timeZone}). ` +
        "Only call this after Aqsa has explicitly approved that day's video in the conversation. " +
        "Requires confirm: true. Verifies the result with YouTube.",
      inputSchema: {
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Video date, YYYY-MM-DD"),
        confirm: z.literal(true).describe("Must be true: Aqsa has approved publishing this video"),
        approvedBy: z.string().min(1).max(60).default("aqsa").describe("Who approved"),
      },
      outputSchema: { video: videoShape },
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ date, confirm, approvedBy }) => {
      if (!getPublisher) return fail("YouTube is not configured on this server (see docs/DEPLOYMENT.md).");
      try {
        const deps = await getPublisher();
        const video = await approveAndSchedule(deps, {
          runDate: date,
          confirm,
          approvedBy: `mcp:${approvedBy}`,
          publishTime: settings.publishTime,
          timeZone: settings.timeZone,
        });
        const out = { video: videoView(video) };
        return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out };
      } catch (error) {
        return fail(`video_approve failed: ${errorText(error)}`);
      }
    },
  );
}
