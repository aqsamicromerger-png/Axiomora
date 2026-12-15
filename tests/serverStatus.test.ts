import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server/createServer.js";
import { getServerStatus } from "../src/services/statusService.js";
import { parseEnv } from "../src/config/env.js";

describe("statusService", () => {
  it("reports integration states without exposing secrets", () => {
    const status = getServerStatus(parseEnv({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s3cret", OPENAI_API_KEY: "sk-xyz" }));
    expect(status.integrations.youtube.state).toBe("incomplete");
    expect(status.integrations.openai.state).toBe("enabled");
    expect(JSON.stringify(status)).not.toContain("s3cret");
    expect(JSON.stringify(status)).not.toContain("sk-xyz");
  });
});

describe("MCP server", () => {
  it("lists and calls server_status", async () => {
    const server = createServer();
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain("server_status");

    const result = await client.callTool({ name: "server_status", arguments: {} });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ name: "axiomora-mcp" });

    await client.close();
  });
});
