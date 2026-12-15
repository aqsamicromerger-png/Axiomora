import type { Pool } from "../database/pool.js";
import { claimUploadSlot, getVideo, updateVideo, type VideoRecord } from "../database/videoStore.js";
import { writeAudit } from "../jobs/queue.js";
import type { YouTubeApi } from "../providers/youtube.js";
import { publishSlotFor } from "../services/publishTime.js";
import { cleanDescription, cleanTags, cleanTitle } from "../services/youtubeMetadata.js";
import type { VideoPackage } from "../content/videoPackage.js";

export type PublishDeps = { pool: Pool; api: YouTubeApi; channelId: string; actor: string };

export class ChannelMismatchError extends Error {}

/** Every write starts here: the signed-in account must own the AXIOMORA channel. */
export async function assertChannel(deps: PublishDeps): Promise<void> {
  const me = await deps.api.getMyChannel();
  if (me.id !== deps.channelId) {
    throw new ChannelMismatchError(
      `Signed in to channel ${me.id} ("${me.title}") but YOUTUBE_CHANNEL_ID is ${deps.channelId}. Nothing was uploaded.`,
    );
  }
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

export type UploadResult =
  | { outcome: "uploaded"; video: VideoRecord; thumbnailSet: boolean; warnings: string[] }
  | { outcome: "already_exists"; video: VideoRecord };

/**
 * Uploads the day's video as PRIVATE, at most once per channel per date, then reads it
 * back from YouTube to prove it is really private. Never publishes.
 */
export async function uploadDailyVideo(
  deps: PublishDeps,
  input: { pkg: VideoPackage; videoFile: string; thumbnailFile?: string; description: string },
): Promise<UploadResult> {
  const { pool, api, channelId, actor } = deps;
  const runDate = input.pkg.date;
  await assertChannel(deps);

  const title = cleanTitle(input.pkg.title);
  const slot = await claimUploadSlot(pool, channelId, runDate, title);
  if (!slot) return { outcome: "already_exists", video: (await getVideo(pool, channelId, runDate))! };

  let videoId: string;
  try {
    ({ videoId } = await api.uploadPrivateVideo({
      filePath: input.videoFile,
      title,
      description: cleanDescription(input.description),
      tags: cleanTags(input.pkg.tags),
      categoryId: input.pkg.categoryId,
      language: input.pkg.language,
      containsSyntheticMedia: input.pkg.containsSyntheticMedia,
    }));
  } catch (error) {
    await updateVideo(pool, slot.id, { status: "failed", lastError: errorText(error) });
    await writeAudit(pool, { actor, action: "youtube.upload_failed", target: runDate, detail: { error: errorText(error) } });
    throw error;
  }
  let video = await updateVideo(pool, slot.id, { status: "uploaded", youtubeVideoId: videoId, privacyStatus: "private" });
  await writeAudit(pool, { actor, action: "youtube.uploaded_private", target: videoId, detail: { runDate } });

  const warnings: string[] = [];
  let thumbnailSet = false;
  if (input.thumbnailFile) {
    try {
      await api.setThumbnail(videoId, input.thumbnailFile);
      thumbnailSet = true;
    } catch (error) {
      // Custom thumbnails need a phone-verified channel; the video itself is fine without one
      warnings.push(`Thumbnail not set: ${errorText(error)}`);
    }
  }

  const state = await api.getVideoState(videoId);
  if (!state) throw new Error(`Verification failed: YouTube does not return video ${videoId}`);
  if (state.privacyStatus !== "private") {
    video = await updateVideo(pool, video.id, { lastError: `Expected private, YouTube reports ${state.privacyStatus}` });
    throw new Error(`Verification failed: video ${videoId} is ${state.privacyStatus}, expected private`);
  }
  return { outcome: "uploaded", video, thumbnailSet, warnings };
}


/**
 * Aqsa's approval: schedules the day's private video to go public at the publish time
 * (default 17:00 Asia/Karachi). YouTube itself flips it to public at that moment.
 */
export async function approveAndSchedule(
  deps: PublishDeps,
  input: {
    runDate: string;
    confirm: boolean;
    approvedBy: string;
    publishTime: string;
    timeZone: string;
    containsSyntheticMedia?: boolean;
    now?: Date;
  },
): Promise<VideoRecord> {
  if (input.confirm !== true) throw new Error("Approval needs confirm: true");
  const { pool, api, channelId, actor } = deps;
  const video = await getVideo(pool, channelId, input.runDate);
  if (!video?.youtubeVideoId) throw new Error(`No uploaded video for ${input.runDate}`);
  if (video.status !== "uploaded" && video.status !== "scheduled") {
    throw new Error(`The video for ${input.runDate} is ${video.status} and cannot be scheduled`);
  }
  const slot = publishSlotFor(input.runDate, input.publishTime, input.timeZone, input.now);
  if ("error" in slot) throw new Error(slot.error);

  await assertChannel(deps);
  await api.schedulePublish(video.youtubeVideoId, slot.publishAt, input.containsSyntheticMedia);

  const state = await api.getVideoState(video.youtubeVideoId);
  const sameTime = state?.publishAt && new Date(state.publishAt).getTime() === new Date(slot.publishAt).getTime();
  if (!state || state.privacyStatus !== "private" || !sameTime) {
    throw new Error(
      `Verification failed: YouTube reports ${state?.privacyStatus ?? "no video"} with publishAt ${state?.publishAt ?? "unset"}`,
    );
  }
  const updated = await updateVideo(pool, video.id, {
    status: "scheduled",
    publishAt: slot.publishAt,
    approvedBy: input.approvedBy,
    approvedAt: (input.now ?? new Date()).toISOString(),
    lastError: null,
  });
  await writeAudit(pool, {
    actor,
    action: "youtube.scheduled",
    target: video.youtubeVideoId,
    detail: { runDate: input.runDate, publishAt: slot.publishAt, approvedBy: input.approvedBy },
  });
  return updated;
}

/** After the publish time: reads the real state from YouTube and records whether it went public. */
export async function checkPublished(deps: PublishDeps, runDate: string): Promise<VideoRecord | null> {
  const video = await getVideo(deps.pool, deps.channelId, runDate);
  if (!video?.youtubeVideoId) return video;
  const state = await deps.api.getVideoState(video.youtubeVideoId);
  if (state?.privacyStatus === "public" && video.status !== "published") {
    await writeAudit(deps.pool, { actor: deps.actor, action: "youtube.published", target: video.youtubeVideoId });
    return updateVideo(deps.pool, video.id, { status: "published", privacyStatus: "public" });
  }
  if (state?.privacyStatus && state.privacyStatus !== video.privacyStatus) {
    return updateVideo(deps.pool, video.id, { privacyStatus: state.privacyStatus });
  }
  return video;
}
