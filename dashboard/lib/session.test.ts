import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createSession, passwordMatches, verifySession } from "./session.ts";

const SECRET = "s".repeat(40);

test("password check uses the stored hash only", () => {
  const hash = createHash("sha256").update("correct horse").digest("hex");
  assert.equal(passwordMatches("correct horse", hash), true);
  assert.equal(passwordMatches("wrong", hash), false);
  assert.equal(passwordMatches("correct horse", "not-a-hash"), false);
});

test("session cookies expire and cannot be forged", () => {
  const now = Date.UTC(2026, 11, 15);
  const cookie = createSession(SECRET, now);
  assert.equal(verifySession(cookie, SECRET, now + 1000), true);
  assert.equal(verifySession(cookie, SECRET, now + 8 * 86_400_000), false);
  assert.equal(verifySession(cookie, "x".repeat(40), now), false);
  const [exp, mac] = cookie.split(".");
  assert.equal(verifySession(`${Number(exp) + 1}.${mac}`, SECRET, now), false);
  assert.equal(verifySession(cookie, "short", now), false);
  assert.equal(verifySession(undefined, SECRET, now), false);
});
