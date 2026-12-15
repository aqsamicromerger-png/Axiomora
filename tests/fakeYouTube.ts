import type { UploadInput, VideoState, YouTubeApi } from "../src/providers/youtube.js";

export const CHANNEL = "UCy-3RtqSvUqRF06o2szx_tw";

/** Fake YouTube: records every call and behaves like the real API for privacy and publishAt. */
export class FakeYouTube implements YouTubeApi {
  channelId = CHANNEL;
  uploads: UploadInput[] = [];
  videos = new Map<string, VideoState>();
  failUpload = false;
  failThumbnail = false;
  async getMyChannel() {
    return { id: this.channelId, title: "AXIOMORA" };
  }
  async uploadPrivateVideo(input: UploadInput) {
    if (this.failUpload) throw new Error("quotaExceeded");
    this.uploads.push(input);
    const id = `vid${this.uploads.length}`;
    this.videos.set(id, { id, title: input.title, privacyStatus: "private", publishAt: null, uploadStatus: "uploaded" });
    return { videoId: id };
  }
  async setThumbnail() {
    if (this.failThumbnail) throw new Error("The channel is not verified for custom thumbnails");
  }
  async getVideoState(id: string) {
    return this.videos.get(id) ?? null;
  }
  async schedulePublish(id: string, publishAt: string) {
    const v = this.videos.get(id)!;
    this.videos.set(id, { ...v, privacyStatus: "private", publishAt: publishAt.replace(".000Z", "Z") });
  }
}

