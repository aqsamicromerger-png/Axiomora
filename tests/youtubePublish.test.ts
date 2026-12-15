import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "../src/auth/tokenCrypto.js";
import { parseVideoPackage } from "../src/content/videoPackage.js";
import type { Pool } from "../src/database/pool.js";
import { loadRefreshToken, saveRefreshToken } from "../src/database/tokenStore.js";
import { getVideo } from "../src/database/videoStore.js";
import type { UploadInput, VideoState, YouTubeApi } from "../src/providers/youtube.js";
import { publishSlotFor, zonedTimeToUtc } from "../src/services/publishTime.js";
import { cleanDescription, cleanTags, cleanTitle } from "../src/services/youtubeMetadata.js";
import {
  approveAndSchedule,
  ChannelMismatchError,
  checkPublished,
  uploadDailyVideo,
} from "../src/workflows/youtubePublish.js";
import { freshDatabase, hasDb } from "./helpers.js";

const KEY = "a".repeat(64);
const OTHER_KEY = "b".repeat(64);
const CHANNEL = "UCy-3RtqSvUqRF06o2szx_tw";

describe("token encryption", () => {
  it("round-trips and never stores the plain token", () => {
    const sealed = encryptSecret("1//refresh-token", KEY, "google:x");
    expect(sealed).not.toContain("refresh");
    expect(decryptSecret(sealed, KEY, "google:x")).toBe("1//refresh-token");
  });
  it("fails with a wrong key or a different channel, without leaking the value", () => {
    const sealed = encryptSecret("1//refresh-token", KEY, "google:x");
    expect(() => decryptSecret(sealed, OTHER_KEY, "google:x")).toThrow(/ENCRYPTION_KEY is different/);
    expect(() => decryptSecret(sealed, KEY, "google:y")).toThrow(/ENCRYPTION_KEY is different/);
  });
});

describe("publish time", () => {
  it("17:00 in Karachi is 12:00 UTC", () => {
    expect(zonedTimeToUtc("2026-12-16", "17:00", "Asia/Karachi").toISOString()).toBe("2026-12-16T12:00:00.000Z");
  });
  it("handles daylight saving time zones", () => {
    expect(zonedTimeToUtc("2026-07-01", "17:00", "America/New_York").toISOString()).toBe("2026-07-01T21:00:00.000Z");
    expect(zonedTimeToUtc("2026-12-16", "17:00", "America/New_York").toISOString()).toBe("2026-12-16T22:00:00.000Z");
  });
  it("refuses a time that has passed or is under 10 minutes away", () => {
    const now = new Date("2026-12-16T11:55:00Z"); // 16:55 PKT
    expect(publishSlotFor("2026-12-16", "17:00", "Asia/Karachi", now)).toHaveProperty("error");
    expect(publishSlotFor("2026-12-16", "17:00", "Asia/Karachi", new Date("2026-12-16T04:00:00Z"))).toEqual({
      publishAt: "2026-12-16T12:00:00.000Z",
    });
  });
});

describe("metadata cleanup", () => {
  it("removes angle brackets YouTube rejects", () => {
    expect(cleanTitle("Use <AI> tools   today")).toBe("Use AI tools today");
    expect(cleanDescription("a <b> c")).toBe("a b c");
  });
  it("keeps the description under 5000 bytes", () => {
    expect(Buffer.byteLength(cleanDescription("ی".repeat(4000)), "utf8")).toBeLessThanOrEqual(5000);
  });
  it("dedupes tags and keeps the total under 500 characters", () => {
    expect(cleanTags(["AI", "ai", "AI tools", "a,b"])).toEqual(["AI", "AI tools", "a b"]);
    const many = cleanTags(Array.from({ length: 40 }, (_, i) => `long tag number ${i}`));
    const cost = many.reduce((n, t, i) => n + t.length + (t.includes(" ") ? 2 : 0) + (i ? 1 : 0), 0);
    expect(cost).toBeLessThanOrEqual(500);
  });
});

/** Fake YouTube: records every call and behaves like the real API for privacy and publishAt. */
class FakeYouTube implements YouTubeApi {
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

const pkg = parseVideoPackage(JSON.parse(readFileSync(new URL("./fixtures/sample-package.json", import.meta.url), "utf8")));

describe.skipIf(!hasDb)("YouTube publishing workflow (fake YouTube, real PostgreSQL)", () => {
  let pool: Pool;
  let yt: FakeYouTube;
  const deps = () => ({ pool, api: yt, channelId: CHANNEL, actor: "test" });
  const input = { pkg, videoFile: "/tmp/v.mp4", thumbnailFile: "/tmp/t.png", description: "Desc <x>" };
  const morning = new Date(`${pkg.date}T04:00:00Z`);

  beforeAll(async () => {
    pool = await freshDatabase();
  });
  beforeEach(async () => {
    await pool.query("truncate axiomora.videos, axiomora.oauth_tokens, axiomora.audit_log");
    yt = new FakeYouTube();
  });
  afterAll(() => pool?.end());

  it("stores the refresh token encrypted", async () => {
    await saveRefreshToken(pool, KEY, CHANNEL, "1//secret", ["s"]);
    const { rows } = await pool.query("select refresh_token_encrypted from axiomora.oauth_tokens");
    expect(rows[0].refresh_token_encrypted).not.toContain("secret");
    expect(await loadRefreshToken(pool, KEY, CHANNEL)).toBe("1//secret");
    expect(await loadRefreshToken(pool, KEY, "UCxxxxxxxxxxxxxxxxxxxxxx")).toBeNull();
  });

  it("uploads privately once, with cleaned metadata, and verifies it is private", async () => {
    const res = await uploadDailyVideo(deps(), input);
    expect(res.outcome).toBe("uploaded");
    expect(yt.uploads).toHaveLength(1);
    expect(yt.uploads[0]!.description).toBe("Desc x");
    expect(yt.videos.get("vid1")!.privacyStatus).toBe("private");
    const again = await uploadDailyVideo(deps(), input);
    expect(again.outcome).toBe("already_exists");
    expect(yt.uploads).toHaveLength(1);
  });

  it("refuses to upload to a different channel", async () => {
    yt.channelId = "UCaaaaaaaaaaaaaaaaaaaaaa";
    await expect(uploadDailyVideo(deps(), input)).rejects.toBeInstanceOf(ChannelMismatchError);
    expect(yt.uploads).toHaveLength(0);
    expect(await getVideo(pool, CHANNEL, pkg.date)).toBeNull();
  });

  it("records a failed upload and allows a retry", async () => {
    yt.failUpload = true;
    await expect(uploadDailyVideo(deps(), input)).rejects.toThrow("quotaExceeded");
    expect((await getVideo(pool, CHANNEL, pkg.date))!.status).toBe("failed");
    yt.failUpload = false;
    expect((await uploadDailyVideo(deps(), input)).outcome).toBe("uploaded");
  });

  it("keeps the upload when only the thumbnail fails", async () => {
    yt.failThumbnail = true;
    const res = await uploadDailyVideo(deps(), input);
    expect(res).toMatchObject({ outcome: "uploaded", thumbnailSet: false });
  });

  it("schedules 17:00 Karachi only with confirm: true, and verifies it", async () => {
    await uploadDailyVideo(deps(), input);
    const approve = { runDate: pkg.date, approvedBy: "aqsa", publishTime: "17:00", timeZone: "Asia/Karachi", now: morning };
    await expect(approveAndSchedule(deps(), { ...approve, confirm: false })).rejects.toThrow(/confirm/);
    expect(yt.videos.get("vid1")!.publishAt).toBeNull();

    const video = await approveAndSchedule(deps(), { ...approve, confirm: true });
    expect(video).toMatchObject({ status: "scheduled", publishAt: `${pkg.date}T12:00:00.000Z`, approvedBy: "aqsa" });
    expect(yt.videos.get("vid1")!.privacyStatus).toBe("private");
  });

  it("refuses to schedule after the publish time has passed", async () => {
    await uploadDailyVideo(deps(), input);
    await expect(
      approveAndSchedule(deps(), {
        runDate: pkg.date,
        confirm: true,
        approvedBy: "aqsa",
        publishTime: "17:00",
        timeZone: "Asia/Karachi",
        now: new Date(`${pkg.date}T13:00:00Z`),
      }),
    ).rejects.toThrow(/has passed/);
  });

  it("records when YouTube has made the video public", async () => {
    await uploadDailyVideo(deps(), input);
    expect((await checkPublished(deps(), pkg.date))!.status).toBe("uploaded");
    yt.videos.set("vid1", { ...yt.videos.get("vid1")!, privacyStatus: "public" });
    expect((await checkPublished(deps(), pkg.date))!.status).toBe("published");
  });
});
