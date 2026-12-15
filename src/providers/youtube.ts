import { createReadStream } from "node:fs";
import { youtube, type youtube_v3 } from "@googleapis/youtube";
import type { OAuth2Client } from "google-auth-library";

/**
 * The only file that calls the YouTube Data API v3. Workflows depend on the YouTubeApi
 * interface, so tests can use a fake and nothing in tests ever reaches YouTube.
 *
 * Quota (default 10,000 units/day): videos.insert has its own bucket since June 2026;
 * thumbnails.set 50, videos.update 50, videos.list 1, channels.list 1.
 */
export type ChannelInfo = { id: string; title: string };

export type UploadInput = {
  filePath: string;
  title: string;
  description: string;
  tags: string[];
  categoryId: string;
  language: string;
  containsSyntheticMedia: boolean;
};

export type VideoState = {
  id: string;
  title: string;
  privacyStatus: string | null;
  publishAt: string | null;
  uploadStatus: string | null;
};

export interface YouTubeApi {
  getMyChannel(): Promise<ChannelInfo>;
  /** Always uploads as PRIVATE. There is deliberately no way to pass another privacy value. */
  uploadPrivateVideo(input: UploadInput): Promise<{ videoId: string }>;
  setThumbnail(videoId: string, pngPath: string): Promise<void>;
  getVideoState(videoId: string): Promise<VideoState | null>;
  /** Keeps the video private and sets publishAt: YouTube makes it public at that time. */
  schedulePublish(
    videoId: string,
    publishAtIso: string,
    containsSyntheticMedia?: boolean,
  ): Promise<void>;
}

/** rootUrl is only for tests (a local fake server); production always uses Google's default. */
export function createYouTubeApi(
  auth: OAuth2Client,
  rootUrl?: string,
): YouTubeApi {
  const yt = youtube({ version: "v3", auth });
  // Passed on every call: the client builds the upload URL from the per-call rootUrl only
  const opts = rootUrl ? { rootUrl } : {};
  return {
    async getMyChannel() {
      const res = await yt.channels.list(
        { part: ["snippet"], mine: true },
        opts,
      );
      const ch = res.data.items?.[0];
      if (!ch?.id)
        throw new Error("This Google account has no YouTube channel");
      return { id: ch.id, title: ch.snippet?.title ?? "" };
    },

    async uploadPrivateVideo(input) {
      const requestBody: youtube_v3.Schema$Video = {
        snippet: {
          title: input.title,
          description: input.description,
          tags: input.tags,
          categoryId: input.categoryId,
          defaultLanguage: input.language,
          defaultAudioLanguage: input.language,
        },
        status: {
          privacyStatus: "private",
          selfDeclaredMadeForKids: false,
          containsSyntheticMedia: input.containsSyntheticMedia,
          embeddable: true,
          publicStatsViewable: true,
          license: "youtube",
        },
      };
      const res = await yt.videos.insert(
        {
          part: ["snippet", "status"],
          notifySubscribers: true,
          requestBody,
          media: {
            mimeType: "video/mp4",
            body: createReadStream(input.filePath),
          },
        },
        opts,
      );
      if (!res.data.id)
        throw new Error("YouTube accepted the upload but returned no video id");
      return { videoId: res.data.id };
    },

    async setThumbnail(videoId, pngPath) {
      await yt.thumbnails.set(
        {
          videoId,
          media: { mimeType: "image/png", body: createReadStream(pngPath) },
        },
        opts,
      );
    },

    async getVideoState(videoId) {
      const res = await yt.videos.list(
        { part: ["snippet", "status"], id: [videoId] },
        opts,
      );
      const v = res.data.items?.[0];
      if (!v?.id) return null;
      return {
        id: v.id,
        title: v.snippet?.title ?? "",
        privacyStatus: v.status?.privacyStatus ?? null,
        publishAt: v.status?.publishAt ?? null,
        uploadStatus: v.status?.uploadStatus ?? null,
      };
    },

    async schedulePublish(videoId, publishAtIso, containsSyntheticMedia) {
      // Only the status part is sent, so title/description/tags stay as uploaded.
      // embeddable/publicStatsViewable/license reset when omitted, so they are sent explicitly.
      await yt.videos.update(
        {
          part: ["status"],
          requestBody: {
            id: videoId,
            status: {
              privacyStatus: "private",
              publishAt: publishAtIso,
              selfDeclaredMadeForKids: false,
              // omitted = YouTube keeps the value set at upload
              ...(containsSyntheticMedia === undefined
                ? {}
                : { containsSyntheticMedia }),
              embeddable: true,
              publicStatsViewable: true,
              license: "youtube",
            },
          },
        },
        opts,
      );
    },
  };
}
