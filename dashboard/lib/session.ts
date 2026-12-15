import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Password login without a database: the password's SHA-256 hash is in DASHBOARD_PASSWORD_SHA256,
 * and the session cookie is "<expiry>.<HMAC>" signed with DASHBOARD_SESSION_SECRET.
 */
export const SESSION_COOKIE = "axiomora_session";
export const SESSION_DAYS = 7;

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest();

function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

export function passwordMatches(password: string, expectedHashHex: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(expectedHashHex)) return false;
  return safeEqual(sha256(password), Buffer.from(expectedHashHex, "hex"));
}

const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function createSession(secret: string, now = Date.now()): string {
  const exp = String(now + SESSION_DAYS * 86_400_000);
  return `${exp}.${sign(exp, secret)}`;
}

export function verifySession(value: string | undefined, secret: string, now = Date.now()): boolean {
  if (!value || secret.length < 32) return false;
  const [exp, mac] = value.split(".");
  if (!exp || !mac || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  return safeEqual(Buffer.from(mac), Buffer.from(sign(exp, secret)));
}
