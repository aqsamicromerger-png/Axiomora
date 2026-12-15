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

Planned features are listed in `docs/WORKFLOWS.md` and `docs/API-INTEGRATIONS.md`. None are implemented yet.
