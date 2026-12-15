#!/usr/bin/env node
// Cloud entry point (Railway "api" service): `node dist/http.js`.
// The local STDIO entry point (dist/index.js) is unchanged and still used by Claude Code on your PC.
import { getAllIntegrationStatus, getEnv } from "./config/env.js";
import { createPool, isPostgresUrl } from "./database/pool.js";
import { createHttpApp } from "./server/httpApp.js";
import { logger } from "./utils/logger.js";

const env = getEnv();
for (const [name, status] of Object.entries(getAllIntegrationStatus(env))) {
  if (status.state === "incomplete") logger.warn(`Integration "${name}" is incomplete. Missing: ${status.missing.join(", ")}`);
}
if (!env.MCP_TOKEN_SHA256) logger.warn("MCP_TOKEN_SHA256 is not set: /mcp will refuse every request");

const pool = isPostgresUrl(env.DATABASE_URL) ? createPool(env) : null;
const app = createHttpApp({ env, pool });
const server = app.listen(env.PORT, "0.0.0.0", () => logger.info(`AXIOMORA HTTP server listening on port ${env.PORT}`));
server.requestTimeout = 120_000;

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received: closing HTTP server`);
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  server.close(async () => {
    await pool?.end().catch(() => undefined);
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
