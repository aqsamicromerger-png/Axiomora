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
