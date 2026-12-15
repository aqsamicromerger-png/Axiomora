import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerJobTools, type PoolGetter } from "../tools/jobTools.js";
import { registerServerStatusTool } from "../tools/serverStatus.js";
import { registerVideoTools, type PublisherGetter, type VideoToolSettings } from "../tools/videoTools.js";

export const SERVER_NAME = "axiomora-mcp";
export const SERVER_VERSION = "0.1.0";

export type ServerDeps = {
  /** Returns the database pool, or null when no PostgreSQL DATABASE_URL is set. */
  getPool?: PoolGetter;
  /** Signed-in YouTube client for the approve tool, or null when YouTube is not configured. */
  getPublisher?: PublisherGetter | null;
  videoSettings?: VideoToolSettings;
};

/** Creates the MCP server and registers every tool. Used by both STDIO (local) and HTTP (cloud). */
export function createServer(deps: ServerDeps = {}): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  registerServerStatusTool(server);
  registerJobTools(server, deps.getPool ?? (() => null));
  registerVideoTools(
    server,
    deps.getPool ?? (() => null),
    deps.getPublisher ?? null,
    deps.videoSettings ?? { publishTime: "17:00", timeZone: "Asia/Karachi" },
  );
  return server;
}
