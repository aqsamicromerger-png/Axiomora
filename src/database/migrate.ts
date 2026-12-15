import type { Pool } from "./pool.js";
import { migrations as allMigrations, type Migration } from "./migrations.js";

const LOCK_ID = 7_412_026; // any constant: stops two deploys migrating at the same time

/** Applies pending migrations, each in its own transaction. Returns the ids applied now. */
export async function runMigrations(pool: Pool, migrations: Migration[] = allMigrations): Promise<string[]> {
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await client.query("create schema if not exists axiomora");
    await client.query(
      "create table if not exists axiomora.schema_migrations (id text primary key, applied_at timestamptz not null default now())",
    );
    await client.query("alter table axiomora.schema_migrations enable row level security");
    const { rows } = await client.query<{ id: string }>("select id from axiomora.schema_migrations");
    const done = new Set(rows.map((r) => r.id));

    for (const migration of migrations) {
      if (done.has(migration.id)) continue;
      try {
        await client.query("begin");
        await client.query(migration.sql);
        await client.query("insert into axiomora.schema_migrations (id) values ($1)", [migration.id]);
        await client.query("commit");
        applied.push(migration.id);
      } catch (error) {
        await client.query("rollback");
        throw new Error(`Migration ${migration.id} failed: ${error instanceof Error ? error.message : error}`);
      }
    }
    return applied;
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_ID]).catch(() => undefined);
    client.release();
  }
}
