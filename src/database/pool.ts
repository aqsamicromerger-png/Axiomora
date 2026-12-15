import pg from "pg";
import type { Env } from "../config/env.js";
import { EnvError } from "../config/env.js";

export type Pool = pg.Pool;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** True when DATABASE_URL points at PostgreSQL (the cloud job queue needs Postgres, not file: storage). */
export function isPostgresUrl(url: string | undefined): url is string {
  return !!url && /^postgres(ql)?:\/\//i.test(url);
}

/**
 * Builds pg connection options. SSL is decided by DATABASE_SSL, never by the URL,
 * so a "?sslmode=" left in the URL cannot silently weaken the setting.
 */
export function buildPoolConfig(env: Env): pg.PoolConfig {
  if (!isPostgresUrl(env.DATABASE_URL)) {
    throw new EnvError("DATABASE_URL must be a postgres:// or postgresql:// URL for the cloud job queue.");
  }
  const url = new URL(env.DATABASE_URL);
  url.searchParams.delete("sslmode");
  url.searchParams.delete("ssl");

  const mode = env.DATABASE_SSL ?? (LOCAL_HOSTS.has(url.hostname) ? "disable" : "require");
  let ssl: pg.PoolConfig["ssl"];
  if (mode === "disable") ssl = false;
  else if (mode === "require") ssl = { rejectUnauthorized: false };
  else {
    if (!env.DATABASE_SSL_CA) throw new EnvError("DATABASE_SSL=verify-full needs DATABASE_SSL_CA (the CA certificate).");
    ssl = { rejectUnauthorized: true, ca: env.DATABASE_SSL_CA.replace(/\\n/g, "\n") };
  }

  return {
    connectionString: url.toString(),
    ssl,
    max: 5, // small: Supabase Free has a limited number of connections
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    application_name: "axiomora",
  };
}

export function createPool(env: Env): Pool {
  const pool = new pg.Pool(buildPoolConfig(env));
  // An idle client losing its connection must not crash the process.
  pool.on("error", () => undefined);
  return pool;
}

/** Quick readiness probe used by /ready. */
export async function checkDatabase(pool: Pool, timeoutMs = 3000): Promise<boolean> {
  const timeout = new Promise<false>((resolve) => setTimeout(() => resolve(false), timeoutMs).unref());
  const query = pool.query("select 1").then(
    () => true,
    () => false,
  );
  return Promise.race([query, timeout]);
}
