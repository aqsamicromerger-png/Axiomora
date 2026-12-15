import { describe, expect, it } from "vitest";
import { EnvError, getIntegrationStatus, parseEnv, requireIntegration } from "../src/config/env.js";

const youtube = {
  GOOGLE_CLIENT_ID: "client-id.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "top-secret-value",
  GOOGLE_REDIRECT_URI: "http://localhost:3000/oauth2callback",
  YOUTUBE_CHANNEL_ID: "UC" + "a".repeat(22),
  ENCRYPTION_KEY: "ab".repeat(32),
};

describe("parseEnv", () => {
  it("works with an empty environment and applies defaults", () => {
    const env = parseEnv({});
    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(3000);
  });

  it("treats empty values as not set", () => {
    expect(parseEnv({ OPENAI_API_KEY: "", PORT: "" }).OPENAI_API_KEY).toBeUndefined();
  });

  it("rejects bad formats with the variable name", () => {
    expect(() => parseEnv({ PORT: "abc" })).toThrow(/PORT/);
    expect(() => parseEnv({ ENCRYPTION_KEY: "short" })).toThrow(/ENCRYPTION_KEY/);
    expect(() => parseEnv({ GOOGLE_REDIRECT_URI: "not a url" })).toThrow(/GOOGLE_REDIRECT_URI/);
    expect(() => parseEnv({ YOUTUBE_CHANNEL_ID: "my-channel" })).toThrow(/YOUTUBE_CHANNEL_ID/);
  });

  it("never puts a secret value in an error message", () => {
    const secret = "sk-this-should-never-appear-123";
    try {
      parseEnv({ ENCRYPTION_KEY: secret });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      expect((error as Error).message).not.toContain(secret);
    }
  });
});

describe("integrations", () => {
  it("are all disabled when nothing is set", () => {
    const env = parseEnv({});
    expect(getIntegrationStatus(env, "openai").state).toBe("disabled");
    expect(getIntegrationStatus(env, "youtube").state).toBe("disabled");
  });

  it("can be enabled one at a time", () => {
    const env = parseEnv({ ANTHROPIC_API_KEY: "key" });
    expect(getIntegrationStatus(env, "anthropic").state).toBe("enabled");
    expect(getIntegrationStatus(env, "openai").state).toBe("disabled");
  });

  it("reports incomplete YouTube setup with missing names", () => {
    const env = parseEnv({ GOOGLE_CLIENT_ID: "id" });
    const status = getIntegrationStatus(env, "youtube");
    expect(status.state).toBe("incomplete");
    expect(status.missing).toContain("GOOGLE_CLIENT_SECRET");
    expect(status.missing).toContain("ENCRYPTION_KEY");
  });

  it("enables YouTube when all five variables are set", () => {
    expect(getIntegrationStatus(parseEnv(youtube), "youtube").state).toBe("enabled");
  });

  it("requireIntegration gives a clear error listing missing variables", () => {
    expect(() => requireIntegration(parseEnv({}), "search")).toThrow(/SEARCH_API_KEY/);
    expect(() => requireIntegration(parseEnv(youtube), "youtube")).not.toThrow();
  });
});

describe("cloud settings", () => {
  it("defaults the timezone to Asia/Karachi and the runner budget to 12 minutes", () => {
    const env = parseEnv({});
    expect(env.APP_TIMEZONE).toBe("Asia/Karachi");
    expect(env.RUNNER_MAX_MINUTES).toBe(12);
    expect(env.FFMPEG_PATH).toBe("ffmpeg");
  });

  it("rejects an unknown timezone and badly formed token hashes", () => {
    expect(() => parseEnv({ APP_TIMEZONE: "Mars/Olympus" })).toThrow(/APP_TIMEZONE/);
    expect(() => parseEnv({ MCP_TOKEN_SHA256: "not-a-hash" })).toThrow(/MCP_TOKEN_SHA256/);
    expect(() => parseEnv({ DATABASE_SSL: "maybe" })).toThrow(/DATABASE_SSL/);
  });

  it("accepts several token hashes for rotation", () => {
    const hashes = `${"a".repeat(64)},${"b".repeat(64)}`;
    expect(parseEnv({ MCP_TOKEN_SHA256: hashes }).MCP_TOKEN_SHA256).toBe(hashes);
  });

  it("reports R2 storage as incomplete when only some variables are set", () => {
    const status = getIntegrationStatus(parseEnv({ R2_BUCKET: "axiomora" }), "storage");
    expect(status.state).toBe("incomplete");
    expect(status.missing).toEqual(["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]);
  });
});
