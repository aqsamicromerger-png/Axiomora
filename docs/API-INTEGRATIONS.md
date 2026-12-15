# API integrations

Status: **planned, not implemented.** This file records the decisions so implementation follows official APIs.

## Google OAuth 2.0
- Flow: installed/desktop app with a loopback redirect (`GOOGLE_REDIRECT_URI`, e.g. `http://localhost:3000/oauth2callback`).
- Library: official `googleapis` / `google-auth-library` (to be added when auth is built; will ask before installing).
- Tokens: stored locally, gitignored, never logged.
- Identity check: after login, call `channels.list` with `mine=true` and compare the ID with `YOUTUBE_CHANNEL_ID`. Refuse writes if they differ.
- Scopes (request the smallest set needed per feature):
  | Scope | Needed for |
  |---|---|
  | `https://www.googleapis.com/auth/youtube.readonly` | Read channel, videos, playlists |
  | `https://www.googleapis.com/auth/yt-analytics.readonly` | YouTube Analytics reports |
  | `https://www.googleapis.com/auth/youtube.upload` | Upload videos (approval required) |
  | `https://www.googleapis.com/auth/youtube` | Update metadata/thumbnails (approval required) |

## YouTube Data API v3
- Read: `channels.list`, `videos.list`, `playlistItems.list`, `search.list`.
- Write (always needs Aqsa's explicit approval + `confirm: true`): `videos.insert`, `videos.update`, `thumbnails.set`. `videos.delete` is not planned.
- **Quota** (from Google's quota calculator, checked 15 Dec 2026): most methods share a default 10,000 units/day bucket (`videos.list`, `channels.list` = 1 unit; `videos.update`, `thumbnails.set` = 50). Since 1 June 2026, `videos.insert` and `search.list` each have their **own** quota bucket. Google says to check current limits in Cloud Console, so the server will read errors carefully and never retry in loops.
- Sources: https://developers.google.com/youtube/v3/determine_quota_cost , https://developers.google.com/youtube/v3/revision_history

## YouTube Analytics API
- `reports.query` for views, watch time, average view duration, subscribers gained, traffic sources.
- Read-only scope `yt-analytics.readonly`.
- Reference: https://developers.google.com/youtube/analytics/reference

## AI / media providers
- Claude (Anthropic) for research synthesis and scripts. Key: `ANTHROPIC_API_KEY`.
- Voiceover, image and video generation providers: **not chosen yet.** Each will live in `src/providers/` behind an interface, with cost shown before any paid call.

## Rules for every provider
- Lives only in `src/providers/`.
- Inputs and API responses validated with Zod.
- Errors return `isError: true` with a clear message; no fake success.
- Secrets only from `config.ts`.
