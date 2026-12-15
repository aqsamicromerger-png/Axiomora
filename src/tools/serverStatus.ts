import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getServerStatus } from "../services/statusService.js";

const integrationStatus = z.object({
  state: z.enum(["enabled", "disabled", "incomplete"]),
  missing: z.array(z.string()),
});

const outputShape = {
  name: z.string(),
  version: z.string(),
  nodeVersion: z.string(),
  environment: z.string(),
  integrations: z.record(z.string(), integrationStatus),
};

/** server_status: shows which integrations are enabled (never secret values). */
export function registerServerStatusTool(server: McpServer): void {
  server.registerTool(
    "server_status",
    {
      title: "Server status",
      description:
        "Shows the AXIOMORA server version and which integrations are enabled, disabled or incomplete (with missing variable names). Never returns secret values.",
      inputSchema: {},
      outputSchema: outputShape,
    },
    async () => {
      try {
        const status = getServerStatus();
        return {
          content: [{ type: "text", text: JSON.stringify(status, null, 2) }],
          structuredContent: status,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        return { content: [{ type: "text", text: `server_status failed: ${message}` }], isError: true };
      }
    },
  );
}
