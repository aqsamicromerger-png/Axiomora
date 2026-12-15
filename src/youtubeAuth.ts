#!/usr/bin/env node
// One-time sign-in: `npm run youtube:auth`. Opens Google's consent page, receives the code on a
// local loopback address, checks the signed-in channel is AXIOMORA, and stores the refresh token
// ENCRYPTED in the database. The token is never printed.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { getEnv, requireIntegration } from "./config/env.js";
import { createPool } from "./database/pool.js";
import { saveRefreshToken } from "./database/tokenStore.js";
import { buildConsentUrl, createOAuthClient, exchangeCode } from "./auth/googleOAuth.js";
import { createYouTubeApi } from "./providers/youtube.js";
import { logger } from "./utils/logger.js";

const env = getEnv();
requireIntegration(env, "youtube");
requireIntegration(env, "database");

const redirect = new URL(env.GOOGLE_REDIRECT_URI!);
if (!["localhost", "127.0.0.1"].includes(redirect.hostname) || redirect.protocol !== "http:") {
  throw new Error("GOOGLE_REDIRECT_URI must be a loopback address such as http://127.0.0.1:53682/oauth2callback");
}

const client = createOAuthClient({
  clientId: env.GOOGLE_CLIENT_ID!,
  clientSecret: env.GOOGLE_CLIENT_SECRET!,
  redirectUri: redirect.toString(),
});
const state = randomBytes(16).toString("hex");
const { url, codeVerifier } = await buildConsentUrl(client, state);

const code = await new Promise<string>((resolve, reject) => {
  const server = createServer((req, res) => {
    const got = new URL(req.url ?? "/", redirect);
    if (got.pathname !== redirect.pathname) {
      res.writeHead(404).end();
      return;
    }
    const finish = (status: number, text: string) => {
      res.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(text);
      server.close();
    };
    if (got.searchParams.get("state") !== state) {
      finish(400, "State did not match. Close this tab and run youtube:auth again.");
      reject(new Error("OAuth state mismatch"));
    } else if (got.searchParams.get("error")) {
      finish(400, "Access was not granted. You can close this tab.");
      reject(new Error(`Google returned: ${got.searchParams.get("error")}`));
    } else {
      finish(200, "AXIOMORA is connected. You can close this tab and return to the terminal.");
      resolve(got.searchParams.get("code") ?? "");
    }
  });
  server.listen(Number(redirect.port || 80), redirect.hostname, () => {
    process.stderr.write(`\nOpen this link in your browser and sign in with the AXIOMORA channel account:\n\n${url}\n\n`);
  });
  setTimeout(() => {
    server.close();
    reject(new Error("Timed out after 5 minutes waiting for Google sign-in"));
  }, 5 * 60_000).unref();
});

const { refreshToken, scopes } = await exchangeCode(client, code, codeVerifier);
const me = await createYouTubeApi(client).getMyChannel();
if (me.id !== env.YOUTUBE_CHANNEL_ID) {
  logger.error(`Signed in to channel ${me.id} ("${me.title}"), expected ${env.YOUTUBE_CHANNEL_ID}. Token NOT saved.`);
  process.exit(1);
}
const pool = createPool(env);
try {
  await saveRefreshToken(pool, env.ENCRYPTION_KEY!, me.id, refreshToken, scopes);
  logger.info(`Connected "${me.title}" (${me.id}). The refresh token is stored encrypted in the database.`);
} finally {
  await pool.end();
}
