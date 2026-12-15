#!/usr/bin/env node
// Entry point for `npm run migrate` (Railway pre-deploy command on the api service).
import { getEnv, requireIntegration } from "./config/env.js";
import { runMigrations } from "./database/migrate.js";
import { createPool } from "./database/pool.js";
import { logger } from "./utils/logger.js";

const env = getEnv();
requireIntegration(env, "database");
const pool = createPool(env);
try {
  const applied = await runMigrations(pool);
  logger.info(applied.length ? `Applied migrations: ${applied.join(", ")}` : "Database is up to date");
} catch (error) {
  logger.error("Migration failed", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
