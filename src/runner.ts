#!/usr/bin/env node
// Railway Cron entry point (`node dist/runner.js`). Runs due jobs, then EXITS:
// Railway skips the next cron run while this process is still alive.
import { getEnv, requireIntegration } from "./config/env.js";
import { createPool } from "./database/pool.js";
import { handlers } from "./jobs/handlers.js";
import { runOnce } from "./jobs/runner.js";
import { createR2Storage } from "./providers/r2Storage.js";
import { getIntegrationStatus } from "./config/env.js";
import { logger } from "./utils/logger.js";

let stopping = false;
process.on("SIGTERM", () => {
  stopping = true;
  logger.warn("SIGTERM received: finishing the current job, then exiting");
});

const env = getEnv();
requireIntegration(env, "database");
const pool = createPool(env);
const storage = getIntegrationStatus(env, "storage").state === "enabled" ? createR2Storage(env) : null;

try {
  const summary = await runOnce({
    env,
    pool,
    storage,
    handlers,
    maxMinutes: env.RUNNER_MAX_MINUTES,
    shouldStop: () => stopping,
  });
  logger.info(`Runner finished: ${JSON.stringify(summary)}`);
  if (summary.failed > 0) process.exitCode = 1; // shows the failed run in Railway
} catch (error) {
  logger.error("Runner crashed", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
