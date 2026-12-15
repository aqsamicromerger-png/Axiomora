import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerServerStatusTool } from "../tools/serverStatus.js";

export const SERVER_NAME = "axiomora-mcp";
export const SERVER_VERSION = "0.1.0";

/** Creates the MCP server and registers every tool. */
export function createServer(): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  registerServerStatusTool(server);
  return server;
}
