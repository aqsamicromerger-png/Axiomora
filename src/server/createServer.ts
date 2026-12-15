import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerJobTools, type PoolGetter } from "../tools/jobTools.js";
import { registerServerStatusTool } from "../tools/serverStatus.js";

export const SERVER_NAME = "axiomora-mcp";
export const SERVER_VERSION = "0.1.0";

export type ServerDeps = {
  /** Returns the database pool, or null when no PostgreSQL DATABASE_URL is set. */
  getPool?: PoolGetter;
};

/** Creates the MCP server and registers every tool. Used by both STDIO (local) and HTTP (cloud). */
export function createServer(deps: ServerDeps = {}): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  registerServerStatusTool(server);
  registerJobTools(server, deps.getPool ?? (() => null));
  return server;
}
