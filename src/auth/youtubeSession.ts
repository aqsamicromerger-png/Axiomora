import type { Env } from "../config/env.js";
import { requireIntegration } from "../config/env.js";
import type { Pool } from "../database/pool.js";
import { loadRefreshToken } from "../database/tokenStore.js";
import { createYouTubeApi, type YouTubeApi } from "../providers/youtube.js";
import { authorizedClient } from "./googleOAuth.js";

/** Builds a YouTube client for the configured channel from the encrypted token in the database. */
export async function openYouTube(env: Env, pool: Pool): Promise<{ api: YouTubeApi; channelId: string }> {
  requireIntegration(env, "youtube");
  const channelId = env.YOUTUBE_CHANNEL_ID!;
  const refreshToken = await loadRefreshToken(pool, env.ENCRYPTION_KEY!, channelId);
  if (!refreshToken) {
    throw new Error(`YouTube is not connected for ${channelId} yet. Run "npm run youtube:auth" once (see docs/DEPLOYMENT.md).`);
  }
  const client = authorizedClient(
    { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET!, redirectUri: env.GOOGLE_REDIRECT_URI },
    refreshToken,
  );
  return { api: createYouTubeApi(client), channelId };
}
