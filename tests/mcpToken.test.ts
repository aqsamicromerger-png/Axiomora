import { describe, expect, it } from "vitest";
import { hashToken, isValidToken, parseTokenHashes } from "../src/auth/mcpToken.js";

describe("MCP bearer token", () => {
  const token = "a-long-random-token-for-tests";
  const allowed = parseTokenHashes(`${hashToken("old-token")},${hashToken(token)}`);

  it("accepts a token whose hash is listed (several hashes allow rotation)", () => {
    expect(isValidToken(token, allowed)).toBe(true);
    expect(isValidToken("old-token", allowed)).toBe(true);
  });

  it("rejects wrong, empty or oversized tokens", () => {
    expect(isValidToken("wrong", allowed)).toBe(false);
    expect(isValidToken("", allowed)).toBe(false);
    expect(isValidToken("x".repeat(600), allowed)).toBe(false);
    expect(isValidToken(token, [])).toBe(false);
  });

  it("hashes are lowercase hex SHA-256", () => {
    expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
