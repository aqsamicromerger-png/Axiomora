import { parseEnv, type Env } from "../src/config/env.js";
import { createPool, type Pool } from "../src/database/pool.js";
import { runMigrations } from "../src/database/migrate.js";

/**
 * Database tests run only when TEST_DATABASE_URL points at a THROWAWAY PostgreSQL database:
 * they drop and recreate the "axiomora" schema. Never point it at Supabase production.
 */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const hasDb = !!TEST_DATABASE_URL;

/** S3-compatible test server (e.g. moto_server) for storage tests. */
export const TEST_S3_ENDPOINT = process.env.TEST_S3_ENDPOINT;

export function testEnv(extra: Record<string, string> = {}): Env {
  return parseEnv({ NODE_ENV: "test", DATABASE_URL: TEST_DATABASE_URL ?? "", ...extra });
}

export async function freshDatabase(env: Env = testEnv()): Promise<Pool> {
  const pool = createPool(env);
  await pool.query("drop schema if exists axiomora cascade");
  await runMigrations(pool);
  return pool;
}
