# AXIOMORA cloud deployment (Railway + Supabase + Cloudflare R2)

This guide puts AXIOMORA online on the approved **starter** stack (target USD $10–20/month).
Your local setup (Claude Code on your PC over STDIO) keeps working exactly as before.

> Golden rules: real secrets go **only** into Railway → Variables (or your own password manager).
> Never paste them in chat, in GitHub, in `.env.example` or in an issue.
> Nothing in this deployment uploads to YouTube. YouTube comes in a later phase and still needs your approval for every publish.

## What runs where

| Piece | Where | Command | Always on? |
|---|---|---|---|
| `api` service: health checks + remote MCP endpoint `/mcp` | Railway (Hobby) | `node dist/http.js` (image default) | Yes |
| Database migrations | Railway pre-deploy step of `api` | `node dist/migrate.js` | Runs once per deploy |
| `runner` service: background jobs + FFmpeg rendering | Railway Cron, every 15 min | `node dist/runner.js` | No, it runs then exits |
| Database + job queue | Supabase Free (PostgreSQL) | — | — |
| Video/audio files | Cloudflare R2 (private bucket) | — | — |

Both Railway services build from the same `Dockerfile` (Node 24 + FFmpeg, runs as a non-root user).
There is no Redis: jobs live in the `axiomora.jobs` table and are claimed with `FOR UPDATE SKIP LOCKED`.

### Endpoints

- `GET /health` → `{"status":"ok"}`. Used by Railway's health check. Does not touch the database.
- `GET /ready` → `200 {"status":"ready","database":"ok"}` when the database answers, otherwise `503`.
- `POST /mcp` → remote MCP (Streamable HTTP, stateless). Needs `Authorization: Bearer <your token>`.
  Without a valid token: `401`. If `MCP_TOKEN_SHA256` is not set at all: `503` (closed by default).

### MCP tools (local and remote)

| Tool | What it does |
|---|---|
| `server_status` | Version + which integrations are enabled (names only, never values) |
| `render_test_enqueue` | Queues a 5-second 1080p FFmpeg test render that the runner uploads to R2 |
| `jobs_list` / `job_status` | Shows background jobs, progress, errors and results (read-only) |

## Step 1 – Supabase (free)

1. Go to supabase.com → **New project**. Pick a region close to Railway's region. Save the database password in your password manager.
2. Open **Connect** (top of the project page) and copy the **Session pooler** connection string. It looks like
   `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`.
   - Use the **Session pooler** (port 5432 on `pooler.supabase.com`): it works over IPv4, which Railway needs. The "Direct" host is IPv6-only on the free plan.
   - Do not use the Transaction pooler (port 6543): migrations use a session lock.
3. This value becomes `DATABASE_URL` in Railway. You do not run anything in the Supabase SQL editor: the app creates its own tables.

Security notes: all AXIOMORA tables live in a separate `axiomora` schema that Supabase's public Data API does not expose, and every table has Row Level Security switched on with no policies, so the public "anon" key can read nothing. The server never uses the Supabase service-role key.

Free-plan note: Supabase pauses a free project after about a week with no database activity. The runner talks to the database every 15 minutes, which should keep it active; if it is ever paused, restore it from the Supabase dashboard.

## Step 2 – Cloudflare R2

1. Cloudflare dashboard → **R2 Object Storage**. Cloudflare asks you to "purchase" R2 (add billing) before you can create API tokens. The first 10 GB/month of storage is free. **This is a payment step: only do it if you approve it.**
2. **Create bucket**, e.g. `axiomora-media`. Keep it private (do not enable a public r2.dev URL).
3. R2 → **Manage API tokens** → **Create Account API token** → Permissions **Object Read & Write** → limit it to the bucket above → Create.
4. Copy the **Access Key ID** and **Secret Access Key** straight into your password manager (the secret is shown only once). Note your **Account ID** (R2 overview page).

These become `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.

## Step 3 – Create your remote MCP token (on your PC)

Run this in a terminal on your PC (VS Code terminal is fine). It prints two lines:

```bash
node -e "const c=require('crypto');const t=c.randomBytes(32).toString('hex');console.log('TOKEN (keep secret, for Claude):',t);console.log('MCP_TOKEN_SHA256 (for Railway):',c.createHash('sha256').update(t).digest('hex'))"
```

- Save the **TOKEN** in your password manager. You will give it to Claude Code in Step 6.
- Railway only gets the **hash**. Even someone who reads your Railway variables can't use the hash as a token.
- To rotate: make a new pair, set `MCP_TOKEN_SHA256=<newhash>,<oldhash>`, switch Claude to the new token, then remove the old hash.

## Step 4 – Railway

Railway Hobby costs $5/month (includes $5 of usage). **This is a payment step: only do it if you approve it.**

1. railway.com → **New Project** → **Deploy from GitHub repo** → `aqsamicromerger-png/Axiomora`. Choose the branch you approved.
   Railway finds the `Dockerfile` automatically.
2. Rename this first service to **api**.
3. Project **Settings → Shared Variables** (so both services get them): add
   `NODE_ENV=production`, `APP_TIMEZONE=Asia/Karachi`, `DATABASE_URL`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`. Then in each service → **Variables**, share them into the service.
4. **api** service only → Variables: `MCP_TOKEN_SHA256=<hash from Step 3>`.
5. **api** → Settings:
   - Deploy → **Pre-deploy command**: `node dist/migrate.js`
   - Deploy → **Healthcheck path**: `/health`
   - Networking → **Generate domain** (gives `https://<something>.up.railway.app`). Set `PUBLIC_BASE_URL` to it.
   - Leave the start command empty (the image already runs `node dist/http.js`).
6. Add the **runner**: **New → GitHub repo** → same repo and branch → rename to **runner**. Then Settings:
   - Deploy → **Custom start command**: `node dist/runner.js`
   - Deploy → **Cron schedule**: `*/15 * * * *` (Railway cron is in **UTC**; every 15 minutes is the same in any timezone)
   - Deploy → **Restart policy**: **Never** (it must exit; Railway skips a cron run while the previous one is still running)
   - No domain, no healthcheck.
7. Workspace **Usage → Usage limits**: set the custom email alert at **$10** and, if you chose it, the **hard limit at $20**
   (at the hard limit Railway stops the services). Railway also emails at 75/90/100 % of the hard limit.

Note: Railway's older `railway.json` "config as code" is deprecated and new services don't read it, so this repo has no `railway.json`. The settings above are set once in the dashboard.

## Step 5 – Check it works (in a browser)

1. `https://<your-domain>/health` → `{"status":"ok",...}`
2. `https://<your-domain>/ready` → `{"status":"ready","database":"ok"}`
3. api → **Deployments → latest → Logs** shows `Applied migrations: 001_jobs_daily_runs_audit` (first deploy) or `Database is up to date`.

## Step 6 – Connect Claude Code to the cloud server

On your PC, in the AXIOMORA folder:

```bash
claude mcp add --transport http axiomora-cloud https://<your-domain>/mcp --header "Authorization: Bearer <TOKEN from Step 3>"
```

This saves it in your local (private) Claude settings, not in the repo. Your existing local `axiomora` STDIO server stays as it is.
Then in Claude Code: `/mcp` should list **axiomora-cloud** as connected with 4 tools.

## Step 7 – End-to-end test (render → R2)

1. Ask Claude: "use axiomora-cloud render_test_enqueue". It returns a job id with status `queued`.
2. Wait up to 15 minutes for the next cron run (runner → Deployments shows a run).
3. Ask: "use axiomora-cloud job_status for <id>". Expected: `succeeded`, a `storageKey` like `test-renders/<id>.mp4`,
   and video details `1920x1080`, `hasAudio: true`.
4. In Cloudflare R2 → your bucket → `test-renders/` you see the MP4. You may delete these test files.

If a job fails, `lastError` says why (for example missing R2 variables). Failed jobs retry with a growing delay (1, 2, 4 … minutes) up to their attempt limit.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `/ready` returns 503 `unreachable` | Wrong `DATABASE_URL`, wrong password, Supabase project paused, or the Direct (IPv6) host used instead of the Session pooler |
| Pre-deploy fails with "Migration … failed" | Read the message in the deploy logs; the database was left unchanged (each migration is a transaction) |
| `/mcp` returns 503 | `MCP_TOKEN_SHA256` not set on the **api** service |
| `/mcp` returns 401 | Token in Claude doesn't match the hash; regenerate with Step 3 |
| Runner job fails "R2 storage is not configured" | R2 variables not shared into the **runner** service |
| Runner never runs | Cron schedule empty, or restart policy not "Never" and an old run is still alive |

## Running the same checks locally

```bash
npm run build
npm test                           # unit tests; DB/S3 tests are skipped without the variables below
TEST_DATABASE_URL=postgres://... npm test   # THROWAWAY database only: tests drop the axiomora schema
npm run mcp:check                  # local STDIO server still works
```
