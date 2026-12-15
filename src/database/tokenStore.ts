import type { Pool } from "./pool.js";
import { decryptSecret, encryptSecret } from "../auth/tokenCrypto.js";

/** Saves (or replaces) the encrypted Google refresh token for a channel. */
export async function saveRefreshToken(
  pool: Pool,
  hexKey: string,
  channelId: string,
  refreshToken: string,
  scopes: string[],
): Promise<void> {
  const sealed = encryptSecret(refreshToken, hexKey, `google:${channelId}`);
  await pool.query(
    `insert into axiomora.oauth_tokens (provider, channel_id, refresh_token_encrypted, scopes)
     values ('google', $1, $2, $3)
     on conflict (provider, channel_id)
     do update set refresh_token_encrypted = excluded.refresh_token_encrypted, scopes = excluded.scopes, updated_at = now()`,
    [channelId, sealed, scopes.join(" ")],
  );
}

/** Returns the decrypted refresh token, or null when the channel was never connected. */
export async function loadRefreshToken(pool: Pool, hexKey: string, channelId: string): Promise<string | null> {
  const { rows } = await pool.query<{ refresh_token_encrypted: string }>(
    "select refresh_token_encrypted from axiomora.oauth_tokens where provider = 'google' and channel_id = $1",
    [channelId],
  );
  return rows[0] ? decryptSecret(rows[0].refresh_token_encrypted, hexKey, `google:${channelId}`) : null;
}
