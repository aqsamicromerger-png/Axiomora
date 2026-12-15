# AXIOMORA cloud deployment ($0 plan)

Everything here runs on free plans plus Aqsa's existing Claude Pro subscription.
**No card, no trial, no paid upgrade is needed at any step.** If a screen asks for payment, stop: that
step is wrong, and nothing should be bought.

## What runs where

| Part | Service (free plan) | What it does |
|---|---|---|
| Research + script | Claude Code scheduled task (Claude Pro) | 08:07 PKT: writes `content/<date>/package.json` on the `content` branch. See [automation/daily-claude-task.md](../automation/daily-claude-task.md) |
| Voice + video + upload | GitHub Actions (public repo: standard runners are free) | 09:00 PKT: Kokoro voice `af_heart`, FFmpeg 1080p render, thumbnail, **private** upload, verification. Retries 11:00 and 13:00 |
| Approval | Dashboard, GitHub "Approve video" button, or Claude (`video_approve`) | Schedules the private video to go public at **17:00 Asia/Karachi** |
| Publishing | YouTube itself (`publishAt`) | Makes the approved video public at 17:00. 17:30 PKT check records the result |
| Database | Neon Free Postgres | Job/video history, encrypted Google refresh token, audit log |
| MCP + API | Railway Free (one service, `api`) | `/mcp` remote MCP, `/api/videos` for the dashboard. Sleeps when idle |
| Dashboard | Vercel Hobby (`dashboard/`) | Password login, today's video, approve button, history |
| Video storage | YouTube (private uploads) | No paid object storage. Nothing is kept after the GitHub job ends |

Nothing is ever made public without approval, unless Aqsa later sets `AUTO_PUBLISH=true` herself.
Scheduled GitHub workflows only run on the default branch, so nothing runs until PR #1 is merged.

### Free-tier limits that matter

| Service | Limit | What happens at the limit |
|---|---|---|
| Neon Free | 1 GB storage, 100 compute-hours/month, sleeps after 5 min idle | Stops until next month; never charges (no card on file) |
| Railway Free | $5 of usage/month, 0.5 GB RAM, sleeps after ~10 min idle, no cron | Service stops until next month; never charges. Dashboard shows "API may be waking up" |
| Vercel Hobby | Personal, non-commercial use; generous request limits | Paused, not charged |
| GitHub Actions | Free for public repos on standard runners; 6 h per job | n/a for a ~10 min daily job |
| YouTube Data API | 10,000 units/day; `videos.insert` has its own bucket | Upload fails, retried next run. One video/day uses well under the limit |
| Claude Pro | Normal Pro usage limits; scheduled tasks are a research preview | That day's package is missing; no upload happens |

Check these pages before go-live, because free plans change:
Neon https://neon.com/pricing, Railway https://railway.com/pricing, Vercel https://vercel.com/pricing.

## Secrets: where each one lives

| Value | Where | Never |
|---|---|---|
| `DATABASE_URL` (Neon) | GitHub secret, Railway variable, your PC `.env` | In chat, code, screenshots |
| `ENCRYPTION_KEY` (64 hex) | GitHub secret, Railway variable, your PC `.env`. **Same value in all three** | Anywhere else |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | GitHub secrets, Railway variables, your PC `.env` | In chat |
| MCP/API token | Your password manager, Vercel (`AXIOMORA_API_TOKEN`), Claude Code config | Railway (it only gets the hash) |
| Dashboard password | Your password manager | Vercel (it only gets the hash) |

Make the random values on your PC (VS Code terminal):

```bash
# ENCRYPTION_KEY
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# API/MCP token + the hash for Railway
node -e "const c=require('crypto');const t=c.randomBytes(32).toString('hex');console.log('TOKEN:',t);console.log('MCP_TOKEN_SHA256:',c.createHash('sha256').update(t).digest('hex'))"
# Dashboard password hash (type your password between the quotes) + session secret
node -e "const c=require('crypto');console.log('DASHBOARD_PASSWORD_SHA256:',c.createHash('sha256').update('YOUR-PASSWORD').digest('hex'));console.log('DASHBOARD_SESSION_SECRET:',c.randomBytes(32).toString('hex'))"
```

## Step 1 – Neon database (free)

1. Sign up at https://neon.com (GitHub sign-in is fine). Choose the **Free** plan. No card.
2. Create a project `axiomora`, region **AWS Asia Pacific (Singapore)** (closest to Pakistan).
3. **Connect** → copy the connection string (it ends with `sslmode=require`). This is `DATABASE_URL`.
   Use `DATABASE_SSL=require` everywhere.

## Step 2 – Google Cloud: YouTube API + sign-in client (free, no billing)

1. https://console.cloud.google.com → create project `axiomora`. Do **not** enable billing.
2. **APIs & Services → Library** → enable **YouTube Data API v3**.
3. **Google Auth Platform → Branding**: app name AXIOMORA, your email. **Audience**: External, then
   **Publish app** → *In production*. (In "Testing", Google cancels the sign-in every 7 days.)
   The app stays unverified: Google shows a warning on the sign-in screen; you click
   *Advanced → Go to AXIOMORA*. That is fine for your own channel (up to 100 users).
4. **Data access → Add scopes**: `https://www.googleapis.com/auth/youtube.force-ssl`
   (the smallest single scope that allows upload, thumbnail, scheduling and reading back).
5. **Clients → Create client → Desktop app**, name `axiomora-desktop`. Copy the client ID and secret.

## Step 3 – Connect the YouTube channel (once, on your PC)

On your PC, in a copy of this repository (branch `cloud-deploy` until merged), create `.env`:

```
DATABASE_URL=<Neon string>
DATABASE_SSL=require
ENCRYPTION_KEY=<64 hex>
GOOGLE_CLIENT_ID=<from Step 2>
GOOGLE_CLIENT_SECRET=<from Step 2>
GOOGLE_REDIRECT_URI=http://127.0.0.1:53682/oauth2callback
YOUTUBE_CHANNEL_ID=UCy-3RtqSvUqRF06o2szx_tw
```

Then run:

```bash
npm ci
npm run build
npm run migrate        # creates the tables in Neon
npm run youtube:auth   # prints a Google link
```

Open the link, sign in with the Google account that owns **AXIOMORA**, allow access. The command checks
that the channel is `UCy-3RtqSvUqRF06o2szx_tw` and refuses to save anything if it is not. The refresh
token is stored **encrypted** in Neon; it is never printed or written to a file.

## Step 4 – GitHub settings

Repository → **Settings → Secrets and variables → Actions**.

Secrets: `DATABASE_URL`, `ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
Variables: `YOUTUBE_CHANNEL_ID=UCy-3RtqSvUqRF06o2szx_tw`,
`GOOGLE_REDIRECT_URI=http://127.0.0.1:53682/oauth2callback`, optionally `PUBLISH_TIME` (default `17:00`),
`AUTO_PUBLISH` (default `false`), `CONTENT_BRANCH` (default `content`).

## Step 5 – Railway Free: MCP server + dashboard API

1. https://railway.com → sign in with GitHub → choose the **Free** plan (no card).
2. **New Project → Deploy from GitHub repo** → `Axiomora`. Railway finds the `Dockerfile`.
3. Service **Settings**: start command `node dist/http.js`, pre-deploy command `node dist/migrate.js`,
   health check path `/health`. (Railway no longer reads `railway.json` for new services.)
4. **Variables**: `NODE_ENV=production`, `DATABASE_URL`, `DATABASE_SSL=require`, `ENCRYPTION_KEY`,
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `YOUTUBE_CHANNEL_ID`,
   `MCP_TOKEN_SHA256=<hash>`, `APP_TIMEZONE=Asia/Karachi`, `PUBLISH_TIME=17:00`.
5. **Networking → Generate Domain**. Check in a browser:
   `https://<domain>/health` → `{"status":"ok"}`, `https://<domain>/ready` → `{"status":"ready"}`.
6. Connect Claude Code on your PC (saved in your private settings, not the repo):
   ```bash
   claude mcp add --transport http axiomora-cloud https://<domain>/mcp --header "Authorization: Bearer <TOKEN>"
   ```
   `/mcp` should list 6 tools: `server_status`, `render_test_enqueue`, `jobs_list`, `job_status`,
   `videos_list`, `video_approve`.

## Step 6 – Vercel Hobby: dashboard

1. https://vercel.com → sign up with GitHub → **Hobby** (free).
2. **Add New → Project** → import `Axiomora`. **Root Directory: `dashboard`**. Framework: Next.js.
3. Environment variables: `AXIOMORA_API_URL=https://<railway domain>`, `AXIOMORA_API_TOKEN=<TOKEN>`,
   `DASHBOARD_PASSWORD_SHA256=<hash>`, `DASHBOARD_SESSION_SECRET=<random>`.
4. Deploy, open the URL, sign in with your password.

## Step 7 – Daily Claude task

Follow [automation/daily-claude-task.md](../automation/daily-claude-task.md).

## Step 8 – Live test before go-live (Stage C)

1. Actions → **Daily video** → *Run workflow* (date = a package you created). Expect a summary with
   `"outcome":"uploaded"` and a YouTube id. In YouTube Studio the video must show **Private**.
2. Dashboard: today's card says *Private, waiting for your approval*.
3. Approve (dashboard, Actions → **Approve video**, or ask Claude to run `video_approve`). Studio must show
   **Scheduled** for 17:00. Approval is refused after 16:50, because YouTube needs a future time.
4. After 17:30 the check run records **published**.

## How to approve a video

- **Dashboard**: tick "I watched this video…" → *Approve and schedule*.
- **GitHub** (works in the mobile app): Actions → *Approve video* → *Run workflow*, tick confirm.
- **Claude**: "Approve today's AXIOMORA video" → Claude calls `video_approve` with `confirm: true`.

To stop a scheduled video: YouTube Studio → the video → Visibility → Private (removes the schedule).

## Troubleshooting

| Problem | Fix |
|---|---|
| Daily run says "No package" | The Claude task did not run or pushed to another branch. Check `CONTENT_BRANCH` |
| `YouTube is not connected` | Run Step 3 again |
| `Could not decrypt the stored token` | `ENCRYPTION_KEY` differs between PC, GitHub and Railway. Make them equal and run Step 3 again |
| `Signed in to channel … expected …` | You chose the wrong Google account/brand account at sign-in |
| `invalid_grant` | Google cancelled the sign-in (app in Testing mode, password change or access removed). Publish the app (Step 2.3), run Step 3 |
| Thumbnail not set (warning) | Custom thumbnails need a phone-verified channel: https://www.youtube.com/verify |
| Dashboard: API may be waking up | Railway Free sleeps; reload after a few seconds |

## Run the checks locally

```bash
npm ci && npm run typecheck && npm test   # database tests need TEST_DATABASE_URL (throwaway database)
npm run mcp:check                          # local STDIO MCP still works
npm run package:check -- tests/fixtures/sample-package.json
cd dashboard && npm ci && npm test && npx next build
```
