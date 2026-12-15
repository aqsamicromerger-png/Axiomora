import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";
import { buildPoolConfig, isPostgresUrl } from "../src/database/pool.js";

describe("database connection settings", () => {
  it("uses no SSL for a local database and encrypted SSL for a remote one", () => {
    expect(buildPoolConfig(parseEnv({ DATABASE_URL: "postgres://u:p@localhost:5432/db" })).ssl).toBe(false);
    const remote = buildPoolConfig(parseEnv({ DATABASE_URL: "postgresql://u:p@db.example.supabase.co:5432/postgres" }));
    expect(remote.ssl).toEqual({ rejectUnauthorized: false });
  });

  it("ignores sslmode in the URL so DATABASE_SSL decides", () => {
    const cfg = buildPoolConfig(parseEnv({ DATABASE_URL: "postgres://u:p@localhost/db?sslmode=disable", DATABASE_SSL: "require" }));
    expect(cfg.connectionString).not.toContain("sslmode");
    expect(cfg.ssl).toEqual({ rejectUnauthorized: false });
  });

  it("needs a CA certificate for verify-full", () => {
    expect(() => buildPoolConfig(parseEnv({ DATABASE_URL: "postgres://h.example/db", DATABASE_SSL: "verify-full" }))).toThrow(
      /DATABASE_SSL_CA/,
    );
  });

  it("refuses non-Postgres URLs", () => {
    expect(isPostgresUrl("file:./data/axiomora.db")).toBe(false);
    expect(() => buildPoolConfig(parseEnv({ DATABASE_URL: "file:./data/x.db" }))).toThrow(/postgres/);
  });
});
