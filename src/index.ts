#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { EnvError, getAllIntegrationStatus, getEnv } from "./config/env.js";
import { createPool, isPostgresUrl, type Pool } from "./database/pool.js";
import { createServer } from "./server/createServer.js";
import { publisherFor, videoSettingsFor } from "./server/publisher.js";
import { logger } from "./utils/logger.js";

async function main(): Promise<void> {
  const env = getEnv(); // fails fast with a clear message if a value has the wrong format

  for (const [name, status] of Object.entries(getAllIntegrationStatus(env))) {
    if (status.state === "incomplete") {
      logger.warn(`Integration "${name}" is incomplete. Missing: ${status.missing.join(", ")}`);
    }
  }

  // The job tools use PostgreSQL only when DATABASE_URL is a postgres:// URL. Connected lazily.
  let pool: Pool | null = null;
  const getPool = () => {
    if (!isPostgresUrl(env.DATABASE_URL)) return null;
    pool ??= createPool(env);
    return pool;
  };

  const server = createServer({
    getPool,
    getPublisher: publisherFor(env, getPool, "mcp-stdio"),
    videoSettings: videoSettingsFor(env),
  });
  await server.connect(new StdioServerTransport());
  logger.info("AXIOMORA MCP server running on STDIO");
}

main().catch((error: unknown) => {
  if (error instanceof EnvError) logger.error("Configuration error", error);
  else logger.error("Fatal error starting server", error);
  process.exit(1);
});
