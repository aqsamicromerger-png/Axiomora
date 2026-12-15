import { getAllIntegrationStatus, getEnv, type Env } from "../config/env.js";
import type { ServerStatus } from "../types/index.js";

/** Reports which integrations are enabled. Returns variable names only, never values. */
export function getServerStatus(env: Env = getEnv()): ServerStatus {
  return {
    name: "axiomora-mcp",
    version: "0.1.0",
    nodeVersion: process.version,
    environment: env.NODE_ENV,
    integrations: getAllIntegrationStatus(env),
  };
}
