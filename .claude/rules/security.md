# Security rules

- Never hardcode API keys, client secrets or tokens. Load them from `.env` through `src/config/env.ts`.
- Never print secrets in logs, errors or tool outputs. Redact them.
- `.env`, OAuth token files and `client_secret*.json` are gitignored and must never be committed.
- Use official Google OAuth 2.0; request the smallest scopes needed.
- After auth, verify the channel ID matches `YOUTUBE_CHANNEL_ID` before any write.
- Validate every external input with Zod.
- Sensitive operations (upload, publish, update metadata, delete, reply to comments) need explicit approval from Aqsa in the conversation, and a `confirm: true` field in the tool input.
- Respect YouTube API quotas: cache reads and avoid repeated `search.list` calls. Since June 2026, `search.list` and `videos.insert` have their own quota buckets; check limits in Google Cloud Console (see docs/API-INTEGRATIONS.md).
- Protect user data: keep channel data, analytics and tokens on this machine (data/, gitignored); never send them to third-party services without Aqsa's approval.
- Request confirmation before any sensitive operation, even if a tool or workflow seems to allow it.
