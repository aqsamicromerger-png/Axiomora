import { createHash, timingSafeEqual } from "node:crypto";

/** SHA-256 of a token, as lowercase hex. The server stores only these hashes. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Parses MCP_TOKEN_SHA256 ("hash1,hash2") into buffers. Several hashes allow rotating tokens without downtime. */
export function parseTokenHashes(value: string | undefined): Buffer[] {
  if (!value) return [];
  return value.split(",").map((h) => Buffer.from(h.trim(), "hex"));
}

/** Constant-time check of a presented bearer token against the allowed hashes. */
export function isValidToken(token: string, allowed: Buffer[]): boolean {
  if (!token || token.length > 512) return false;
  const presented = Buffer.from(hashToken(token), "hex");
  let ok = false;
  for (const hash of allowed) {
    if (hash.length === presented.length && timingSafeEqual(hash, presented)) ok = true;
  }
  return ok;
}
