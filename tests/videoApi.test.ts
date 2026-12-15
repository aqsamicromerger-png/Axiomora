import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { readFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/auth/mcpToken.js";
import { parseVideoPackage } from "../src/content/videoPackage.js";
import type { Pool } from "../src/database/pool.js";
import { createHttpApp } from "../src/server/httpApp.js";
import { uploadDailyVideo } from "../src/workflows/youtubePublish.js";
import { CHANNEL, FakeYouTube } from "./fakeYouTube.js";
import { freshDatabase, hasDb, testEnv } from "./helpers.js";

const TOKEN = "dash-token-" + "q".repeat(40);
const pkg = parseVideoPackage(JSON.parse(readFileSync(new URL("./fixtures/sample-package.json", import.meta.url), "utf8")));
// A date far enough ahead that 17:00 Karachi is always in the future when the test runs
const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!hasDb)("dashboard API and video MCP tools (fake YouTube)", () => {
  let pool: Pool;
  let server: Server;
  let url: string;
  const yt = new FakeYouTube();

  beforeAll(async () => {
    pool = await freshDatabase();
    const deps = { pool, api: yt, channelId: CHANNEL, actor: "test" };
    await uploadDailyVideo(deps, { pkg: { ...pkg, date: future }, videoFile: "/tmp/v.mp4", description: "d" });
    const env = testEnv({ MCP_TOKEN_SHA256: hashToken(TOKEN), YOUTUBE_CHANNEL_ID: CHANNEL });
    server = createHttpApp({ env, pool, getPublisher: async () => deps }).listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    server?.close();
    await pool?.end();
  });

  const auth = { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };

  it("refuses the dashboard API without the token", async () => {
    expect((await fetch(`${url}/api/videos`)).status).toBe(401);
    const res = await fetch(`${url}/api/videos/${future}/approve`, { method: "POST", body: '{"confirm":true}' });
    expect(res.status).toBe(401);
  });

  it("lists the uploaded private video", async () => {
    const res = await fetch(`${url}/api/videos`, { headers: auth });
    const body = await res.json();
    expect(body).toMatchObject({ publishTime: "17:00", timeZone: "Asia/Karachi", autoPublish: false });
    expect(body.videos[0]).toMatchObject({ runDate: future, status: "uploaded", privacyStatus: "private" });
  });

  it("does not approve without confirm: true", async () => {
    const res = await fetch(`${url}/api/videos/${future}/approve`, { method: "POST", headers: auth, body: "{}" });
    expect(res.status).toBe(400);
    expect(yt.videos.get("vid1")!.publishAt).toBeNull();
  });

  it("MCP video_approve rejects confirm: false and schedules with confirm: true", async () => {
    const client = new Client({ name: "t", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } } }),
    );
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["videos_list", "video_approve"]));

    const bad = await client.callTool({ name: "video_approve", arguments: { date: future, confirm: false } });
    expect(bad.isError).toBe(true);
    expect(yt.videos.get("vid1")!.publishAt).toBeNull();

    const ok = await client.callTool({ name: "video_approve", arguments: { date: future, confirm: true } });
    expect(ok.isError).toBeFalsy();
    expect(ok.structuredContent).toMatchObject({ video: { status: "scheduled", publishAt: `${future}T12:00:00.000Z` } });
    await client.close();
  });

  it("dashboard approve is idempotent once scheduled", async () => {
    const res = await fetch(`${url}/api/videos/${future}/approve`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ confirm: true, approvedBy: "aqsa" }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).video).toMatchObject({ status: "scheduled", approvedBy: "dashboard:aqsa" });
  });
});
