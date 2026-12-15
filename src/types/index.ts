import type { IntegrationName, IntegrationStatus } from "../config/env.js";

// A `type` (not `interface`) so it can be returned as MCP structuredContent.
export type ServerStatus = {
  name: string;
  version: string;
  nodeVersion: string;
  environment: string;
  integrations: Record<IntegrationName, IntegrationStatus>;
};
