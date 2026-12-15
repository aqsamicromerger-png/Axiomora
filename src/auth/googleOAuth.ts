import { OAuth2Client } from "google-auth-library";

/**
 * Google OAuth 2.0 (official google-auth-library).
 *
 * Scope: youtube.force-ssl is the smallest single scope that allows everything the daily
 * pipeline needs: upload (videos.insert), thumbnail (thumbnails.set), scheduling
 * (videos.update needs youtube or youtube.force-ssl) and reading the channel/video back.
 * Analytics will add yt-analytics.readonly later, after Aqsa approves that feature.
 */
export const YOUTUBE_SCOPES = ["https://www.googleapis.com/auth/youtube.force-ssl"] as const;

export type GoogleClientConfig = { clientId: string; clientSecret: string; redirectUri?: string };

export function createOAuthClient(cfg: GoogleClientConfig): OAuth2Client {
  return new OAuth2Client({ clientId: cfg.clientId, clientSecret: cfg.clientSecret, redirectUri: cfg.redirectUri });
}

/** Client that refreshes its own short-lived access tokens from the stored refresh token. */
export function authorizedClient(cfg: GoogleClientConfig, refreshToken: string): OAuth2Client {
  const client = createOAuthClient(cfg);
  client.setCredentials({ refresh_token: refreshToken });
  return client;
}

/** Consent URL with PKCE. prompt=consent makes Google return a refresh token every time. */
export async function buildConsentUrl(client: OAuth2Client, state: string): Promise<{ url: string; codeVerifier: string }> {
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const url = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [...YOUTUBE_SCOPES],
    include_granted_scopes: true,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256" as never,
  });
  return { url, codeVerifier: codeVerifier! };
}

/** Swaps the one-time code for tokens. Throws when Google returns no refresh token. */
export async function exchangeCode(
  client: OAuth2Client,
  code: string,
  codeVerifier: string,
): Promise<{ refreshToken: string; scopes: string[] }> {
  const { tokens } = await client.getToken({ code, codeVerifier });
  if (!tokens.refresh_token) {
    throw new Error(
      "Google did not return a refresh token. Remove AXIOMORA from https://myaccount.google.com/permissions and run youtube-auth again.",
    );
  }
  const scopes = (tokens.scope ?? "").split(" ").filter(Boolean);
  const missing = YOUTUBE_SCOPES.filter((s) => !scopes.includes(s));
  if (missing.length) throw new Error(`Permission was not granted for: ${missing.join(", ")}. Tick every box on the consent screen.`);
  client.setCredentials(tokens);
  return { refreshToken: tokens.refresh_token, scopes };
}
