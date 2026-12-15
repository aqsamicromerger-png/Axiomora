# Architecture

AXIOMORA-MCP is a local **MCP server** (Model Context Protocol). Claude Code starts it as a child process and talks to it over **STDIO** (standard input/output). Claude asks for a tool, the server runs it and returns a structured result.

```
Claude Code ──(reads .mcp.json, starts)──► node dist/index.js
     ▲                                            │
     └──────────── MCP messages over STDIO ◄──────┘

src/index.ts            starts the server + STDIO transport
src/server/             createServer(): builds McpServer, registers tools
src/tools/              one file per MCP tool: Zod input/output schema + thin handler
src/workflows/          multi-step pipelines that combine services
src/services/           business logic, testable without network
src/providers/          the ONLY place that calls external APIs
src/auth/               Google OAuth 2.0 (tokens, channel identity check)
src/database/           read/write local project data in data/
src/config/env.ts       loads .env, Zod validation, optional integrations
src/utils/              logger.ts (stderr only)
src/types/              shared TypeScript types
```

## Dependency rule
`tools → workflows → services → providers`. A layer only calls the layer below it. This keeps tools small, lets services be unit-tested, and means swapping an API provider touches one folder.

## Data and media
- `data/` – local project data (idea history, research notes, job state). Gitignored.
- `storage/` – generated media: `videos/`, `thumbnails/`, `audio/`. Gitignored.

## How configuration fits together
| File | Read by | Purpose |
|---|---|---|
| `CLAUDE.md` | Claude Code, every session | Short project guide and hard rules |
| `.claude/rules/*.md` | Claude Code, every session | Detailed rules (architecture, security, content) |
| `.claude/skills/*/SKILL.md` | Claude Code, when relevant | Step-by-step procedures (research, script, video, publish, analytics) |
| `.claude/agents/*.md` | Claude Code, when delegating | Specialist subagents |
| `.claude/settings.json` | Claude Code | Permissions: blocks reading `.env`/token files, asks before installs and git commits |
| `.mcp.json` | Claude Code | Starts the `axiomora` STDIO server |
| `.env` | `src/config/env.ts` | Secrets and settings, validated with Zod |
| `package.json` / `tsconfig.json` | npm / TypeScript | Scripts, dependencies, compile settings |

## Current tools
| Tool | What it does | Status |
|---|---|---|
| `server_status` | Version and which integrations are configured (never secret values) | Working, tested |
| `render_test_enqueue` | Queues an FFmpeg 1080p test render that the runner renders, checks and deletes | Working, tested (needs PostgreSQL) |
| `videos_list` | Daily videos with upload/privacy/schedule status (read-only) | Working, tested (needs PostgreSQL) |
| `video_approve` | Schedules a private daily video for 17:00 PKT; needs `confirm: true` | Working with a fake YouTube in tests; live test pending (Stage C) |
| `jobs_list`, `job_status` | Read-only view of background jobs | Working, tested (needs PostgreSQL) |

Planned features are listed in `docs/WORKFLOWS.md` and `docs/API-INTEGRATIONS.md`. None are implemented yet.

## Cloud mode (added for deployment)

Same tools, two extra entry points. See [DEPLOYMENT.md](DEPLOYMENT.md).

```
src/index.ts      STDIO entry (local Claude Code) – unchanged behaviour
src/http.ts       HTTP entry: /health, /ready, /mcp (Streamable HTTP, stateless, bearer token)
src/runner.ts     Job runner entry: claims due jobs, runs them, exits
src/daily.ts      Daily pipeline CLI for GitHub Actions: build | upload | approve | check | status
src/youtubeAuth.ts  One-time Google sign-in; stores the refresh token encrypted
src/checkPackage.ts Validates a video package (npm run package:check)
src/migrate.ts    Applies database migrations (Railway pre-deploy)

src/server/httpApp.ts        Express app (testable without a port)
src/auth/mcpToken.ts         Token hash check (constant time)
src/database/                pool (SSL rules), migrations, migrate runner
src/jobs/queue.ts            PostgreSQL job queue: enqueue (idempotent), claim (SKIP LOCKED), retry/back-off, stale recovery
src/jobs/handlers.ts         Job types (render_test)
src/jobs/runner.ts           One cron run
src/services/renderService.ts  FFmpeg render + ffprobe validation
src/providers/youtube.ts     YouTube Data API v3 (official client): private upload, thumbnail, schedule, read back
src/providers/kokoroTts.ts   Free Kokoro voice (Python, Apache-2.0)
src/auth/googleOAuth.ts      Google OAuth 2.0 (PKCE, loopback), scope youtube.force-ssl
src/auth/tokenCrypto.ts      AES-256-GCM encryption of the refresh token
src/content/videoPackage.ts  Zod schema for the daily video package
src/workflows/buildVideo.ts  package → voice → scenes → MP4 → checks → thumbnail
src/workflows/youtubePublish.ts  upload private (once per day) → approve → publishAt → verify
dashboard/                   Next.js dashboard for Vercel
src/workflows/dailyRun.ts    One run per channel per day (Asia/Karachi date), idempotent – not scheduled yet
```
