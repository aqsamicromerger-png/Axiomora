# Environment variables

All settings live in `.env` (private, gitignored). `.env.example` is the template with empty values.
`npm run setup` creates `.env` from the template **only if `.env` does not already exist**.

Code: `src/config/env.ts` loads `.env`, validates every value with Zod and decides which integrations are on.

## How "enabled" works
Every integration is optional. Fill **all** of its variables to switch it on; leave them empty to keep it off.

| Integration | Variables | State if partly filled |
|---|---|---|
| youtube | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, YOUTUBE_CHANNEL_ID, ENCRYPTION_KEY | incomplete (warning at startup, lists missing names) |
| openai | OPENAI_API_KEY | – |
| anthropic | ANTHROPIC_API_KEY | – |
| video | VIDEO_PROVIDER_API_KEY | – |
| voice | VOICE_PROVIDER_API_KEY | – |
| search | SEARCH_API_KEY | – |
| database | DATABASE_URL (empty = local files in `data/`) | – |

Check states any time: `npm run mcp:check`, or ask Claude to call `server_status`.
Features call `requireIntegration(env, "youtube")`, which stops with a clear message like:
`The "youtube" integration is not configured. Add these to .env: GOOGLE_CLIENT_SECRET, ENCRYPTION_KEY.`

## Errors
- A value with the wrong format (e.g. `PORT=abc`) stops the server with: `PORT: must be a whole number between 1 and 65535`.
- Messages contain variable **names only**, never values. `server_status` returns states, never values.

## Where to get each value

| Variable | Where | Notes |
|---|---|---|
| NODE_ENV | You choose | `development` (default), `test` or `production` |
| PORT | You choose | Default 3000. Local port for the future Google sign-in callback |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → Credentials → Create credentials → OAuth client ID → **Desktop app** | First enable YouTube Data API v3 and YouTube Analytics API and set up the OAuth consent screen (see `docs/SETUP.md`) |
| GOOGLE_REDIRECT_URI | You choose | Suggested: `http://localhost:3000/oauth2callback` (port must match PORT) |
| YOUTUBE_CHANNEL_ID | YouTube → profile picture → Settings → Advanced settings | Starts with `UC`, 24 characters |
| OPENAI_API_KEY | OpenAI platform, API keys page ([help article](https://help.openai.com/en/articles/4936850-where-do-i-find-my-openai-api-key)) | Optional. Paid usage |
| ANTHROPIC_API_KEY | Claude Console ([guide](https://platform.claude.com/docs/en/get-api-key)) | Optional. Paid usage. Claude Code itself does not need this key |
| VIDEO_PROVIDER_API_KEY | Provider not chosen yet | We will pick a provider together and document it |
| VOICE_PROVIDER_API_KEY | Provider not chosen yet | Same as above |
| SEARCH_API_KEY | Provider not chosen yet | Same as above |
| DATABASE_URL | Optional | Leave empty for now. Format example: `file:./data/axiomora.db` |
| ENCRYPTION_KEY | Generate on your PC: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | 64 hex characters. Used to encrypt saved Google tokens. Never share it |

## Safety
- Never paste real keys into chat, code, docs or screenshots.
- If a key leaks, delete it at the provider and create a new one.

## Cloud variables (Railway and GitHub Actions)

Only needed for the cloud deployment. Full steps: [DEPLOYMENT.md](DEPLOYMENT.md).

| Variable | Used by | Notes |
|---|---|---|
| `DATABASE_URL` | api, runner | Supabase **Session pooler** URL (`postgres://…pooler.supabase.com:5432/postgres`) |
| `DATABASE_SSL` | api, runner | `require` (default for remote hosts), `verify-full` (needs `DATABASE_SSL_CA`) or `disable` (local only) |
| `MCP_TOKEN_SHA256` | api | SHA-256 hash(es) of your remote MCP token, comma-separated. Never the token |
| `PUBLIC_BASE_URL` | api | Your Railway domain, e.g. `https://axiomora.up.railway.app` |
| `APP_TIMEZONE` | api, runner | Default `Asia/Karachi` |
| `PUBLISH_TIME` | api, GitHub Actions | Default `17:00` (in `APP_TIMEZONE`): when an approved video goes public |
| `AUTO_PUBLISH` | GitHub Actions | Default `false`: every video waits for Aqsa's approval |
| `KOKORO_MODEL`, `KOKORO_VOICES` | GitHub Actions | Free Kokoro voice model files; integration `tts`. `KOKORO_VOICE` default `af_heart` |
| `FONT_DIR` | GitHub Actions | Folder with the Inter font files |
| `RUNNER_MAX_MINUTES` | runner | Default 12: stop taking new jobs so the run ends before the next cron |
| `FFMPEG_PATH`, `FFPROBE_PATH` | runner | Default `ffmpeg` / `ffprobe` (already in the Docker image) |
