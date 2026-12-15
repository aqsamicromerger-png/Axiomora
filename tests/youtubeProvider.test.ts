import { createServer, type IncomingMessage, type Server } from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { OAuth2Client } from "google-auth-library";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createYouTubeApi } from "../src/providers/youtube.js";

/**
 * Runs the real provider (official @googleapis/youtube client) against a local fake server,
 * to prove what is actually sent over the wire. Nothing reaches YouTube.
 */
type Seen = { method: string; url: string; body: string };
const seen: Seen[] = [];
let server: Server;
let root = "";

const read = (req: IncomingMessage) =>
  new Promise<string>((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const body = await read(req);
    seen.push({ method: req.method!, url: req.url!, body });
    res.setHeader("content-type", "application/json");
    if (req.url!.startsWith("/upload/youtube/v3/videos")) return res.end(JSON.stringify({ id: "abc123" }));
    if (req.url!.startsWith("/youtube/v3/channels"))
      return res.end(JSON.stringify({ items: [{ id: "UCy-3RtqSvUqRF06o2szx_tw", snippet: { title: "AXIOMORA" } }] }));
    if (req.method === "PUT") return res.end(body);
    return res.end(JSON.stringify({ items: [{ id: "abc123", snippet: { title: "T" }, status: { privacyStatus: "private" } }] }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  root = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}/`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

function api() {
  const auth = new OAuth2Client({ clientId: "x", clientSecret: "y" });
  auth.setCredentials({ access_token: "fake", expiry_date: Date.now() + 3_600_000 });
  return createYouTubeApi(auth, root);
}

describe("YouTube provider (official client, fake server)", () => {
  it("uploads with privacyStatus private and not made for kids", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "yt-"));
    const file = path.join(dir, "v.mp4");
    await writeFile(file, "fake video bytes");
    const res = await api().uploadPrivateVideo({
      filePath: file,
      title: "T",
      description: "D",
      tags: ["a"],
      categoryId: "27",
      language: "en",
      containsSyntheticMedia: false,
    });
    expect(res.videoId).toBe("abc123");
    const upload = seen.find((s) => s.url.startsWith("/upload/youtube/v3/videos"))!;
    expect(upload.url).toContain("part=snippet");
    expect(upload.body).toContain('"privacyStatus":"private"');
    expect(upload.body).toContain('"selfDeclaredMadeForKids":false');
    expect(upload.body).toContain("fake video bytes");
  });

  it("schedules by sending only the status part, still private, with publishAt", async () => {
    await api().schedulePublish("abc123", "2026-12-16T12:00:00.000Z");
    const put = seen.find((s) => s.method === "PUT")!;
    expect(put.url).toMatch(/part=status(&|$)/);
    const body = JSON.parse(put.body);
    expect(body.status).toMatchObject({
      privacyStatus: "private",
      publishAt: "2026-12-16T12:00:00.000Z",
      embeddable: true,
      publicStatsViewable: true,
    });
    expect(body.status).not.toHaveProperty("containsSyntheticMedia");
    expect(body).not.toHaveProperty("snippet");
  });

  it("reads the channel and video state", async () => {
    expect((await api().getMyChannel()).id).toBe("UCy-3RtqSvUqRF06o2szx_tw");
    expect((await api().getVideoState("abc123"))!.privacyStatus).toBe("private");
  });
});
