import { openYouTube } from "../auth/youtubeSession.js";
import { getIntegrationStatus, type Env } from "../config/env.js";
import type { Pool } from "../database/pool.js";
import type { PublisherGetter, VideoToolSettings } from "../tools/videoTools.js";

/** Wires the video tools to the real YouTube client when YouTube and the database are configured. */
export function publisherFor(env: Env, getPool: () => Pool | null, actor: string): PublisherGetter | null {
  if (getIntegrationStatus(env, "youtube").state !== "enabled") return null;
  return async () => {
    const pool = getPool();
    if (!pool) throw new Error("YouTube publishing needs a PostgreSQL DATABASE_URL");
    const { api, channelId } = await openYouTube(env, pool);
    return { pool, api, channelId, actor };
  };
}

export function videoSettingsFor(env: Env): VideoToolSettings {
  return { channelId: env.YOUTUBE_CHANNEL_ID, publishTime: env.PUBLISH_TIME, timeZone: env.APP_TIMEZONE };
}
