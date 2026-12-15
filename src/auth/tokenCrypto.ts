import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encrypts small secrets (the Google refresh token) with AES-256-GCM before they are stored
 * in the database. The key is ENCRYPTION_KEY (64 hex characters = 32 bytes), which lives
 * only in Railway / GitHub Secrets, never in the database. Without the key, a database leak
 * reveals nothing usable.
 *
 * Format: "v1.<iv>.<tag>.<ciphertext>", each part base64url.
 */
const VERSION = "v1";

function keyFromHex(hexKey: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) throw new Error("ENCRYPTION_KEY must be 64 hex characters");
  return Buffer.from(hexKey, "hex");
}

export function encryptSecret(plain: string, hexKey: string, context = "axiomora"): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFromHex(hexKey), iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), ct].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptSecret(sealed: string, hexKey: string, context = "axiomora"): string {
  const [version, iv, tag, ct] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || ct === undefined) throw new Error("Encrypted value has an unknown format");
  const decipher = createDecipheriv("aes-256-gcm", keyFromHex(hexKey), Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  try {
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    // Never include the value or key in the message
    throw new Error("Could not decrypt the stored token: ENCRYPTION_KEY is different from the one used to save it");
  }
}
