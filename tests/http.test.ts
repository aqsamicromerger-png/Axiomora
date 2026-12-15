import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/auth/mcpToken.js";
import type { Pool } from "../src/database/pool.js";
import { createHttpApp } from "../src/server/httpApp.js";
import { freshDatabase, hasDb, testEnv } from "./helpers.js";

const TOKEN = "test-token-" + "z".repeat(40);

async function start(app: ReturnType<typeof createHttpApp>): Promise<{ server: Server; url: string }> {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function mcpClient(url: string, token: string): Promise<Client> {
  const client = new Client({ name: "axiomora-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

describe("HTTP server without database or token", () => {
  let server: Server;
  let url: string;
  beforeAll(async () => ({ server, url } = await start(createHttpApp({ env: testEnv({ DATABASE_URL: "" }), pool: null }))));
  afterAll(() => server.close());

  it("/health answers without touching the database", async () => {
    const res = await fetch(`${url}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", name: "axiomora-mcp" });
    expect(res.headers.get("x-powered-by")).toBeNull();
  });

  it("/ready reports that the database is not configured", async () => {
    const res = await fetch(`${url}/ready`);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "not_ready", database: "not_configured" });
  });

  it("/mcp is closed (503) when no token hash is configured", async () => {
    const res = await fetch(`${url}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}` } });
    expect(res.status).toBe(503);
  });
});

describe("HTTP server with token", () => {
  let server: Server;
  let url: string;
  let pool: Pool | null = null;

  beforeAll(async () => {
    pool = hasDb ? await freshDatabase() : null;
    const env = testEnv({ MCP_TOKEN_SHA256: hashToken(TOKEN), ...(hasDb ? {} : { DATABASE_URL: "" }) });
    ({ server, url } = await start(createHttpApp({ env, pool })));
  });
  afterAll(async () => {
    server.close();
    await pool?.end();
  });

  it("refuses a missing or wrong token with 401", async () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    expect((await fetch(`${url}/mcp`, { method: "POST", headers, body })).status).toBe(401);
    const wrong = await fetch(`${url}/mcp`, { method: "POST", headers: { ...headers, Authorization: "Bearer nope" }, body });
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("www-authenticate")).toMatch(/Bearer/);
    await expect(mcpClient(url, "nope")).rejects.toThrow();
  });

  it("answers GET /mcp with 405 (stateless server)", async () => {
    expect((await fetch(`${url}/mcp`)).status).toBe(405);
  });

  it("works as a real MCP server over Streamable HTTP", async () => {
    const client = await mcpClient(url, TOKEN);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["job_status", "jobs_list", "render_test_enqueue", "server_status", "video_approve", "videos_list"]);
    const status = await client.callTool({ name: "server_status", arguments: {} });
    expect(status.isError).toBeFalsy();
    expect((status.structuredContent as { name: string }).name).toBe("axiomora-mcp");
    await client.close();
  });

  it.skipIf(hasDb)("job tools report a clear error when there is no database", async () => {
    const client = await mcpClient(url, TOKEN);
    const res = await client.callTool({ name: "jobs_list", arguments: {} });
    expect(res.isError).toBe(true);
    await client.close();
  });

  it.skipIf(!hasDb)("/ready checks the database, and job tools queue and list jobs", async () => {
    const ready = await fetch(`${url}/ready`);
    expect(ready.status).toBe(200);
    const client = await mcpClient(url, TOKEN);
    const queued = await client.callTool({ name: "render_test_enqueue", arguments: { seconds: 2 } });
    expect(queued.isError).toBeFalsy();
    const id = (queued.structuredContent as { job: { id: string } }).job.id;
    const listed = await client.callTool({ name: "jobs_list", arguments: { status: "queued" } });
    expect((listed.structuredContent as { jobs: { id: string }[] }).jobs.map((j) => j.id)).toContain(id);
    const one = await client.callTool({ name: "job_status", arguments: { id } });
    expect((one.structuredContent as { job: { status: string } }).job.status).toBe("queued");
    const audit = await pool!.query("select action from axiomora.audit_log where target = $1", [id]);
    expect(audit.rows).toEqual([{ action: "job.enqueue" }]);
    await client.close();
  });
});
