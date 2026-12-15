# AXIOMORA – Claude Instructions

AXIOMORA is an AI-powered YouTube automation **MCP server** (TypeScript + Node.js).
- Channel: https://www.youtube.com/@AXIOMORA-y9r
- Reference platform: https://www.autotube.site/ (for ideas only; build our own implementation)

## Mission
Build an intelligent, modular and scalable YouTube automation platform that connects Claude with YouTube APIs, AI research, script writing, video generation, analytics and publishing workflows.

## How to talk to Aqsa
- Explain technical concepts in beginner-friendly language. Aqsa may write in Roman Urdu.
- Give step-by-step instructions for anything she must do herself.

## Development preferences
- TypeScript and Node.js. Modular, reusable architecture. Clean code, small maintainable functions.
- Official APIs and the official MCP SDK wherever possible.
- Validate all inputs with Zod. Write tests for important features. Document every major integration in `docs/`.

## Workflow for every major feature
1. Inspect the existing code.
2. Understand the current architecture (`docs/ARCHITECTURE.md`).
3. Prepare an implementation plan.
4. Identify dependencies (ask before installing major ones).
5. Explain the changes.
6. Implement incrementally.
7. Run tests (`npm run typecheck`, `npm test`).
8. Verify functionality (call the tool through MCP).
9. Update documentation.

Every feature must be functional, tested, documented and maintainable. Never claim completion unless it has actually been verified.

## Commands
- `npm install` – install dependencies
- `npm run dev` – run the MCP server from source (STDIO)
- `npm run build` – compile to `dist/`
- `npm test` – run Vitest tests
- `npm run typecheck` – TypeScript check only
- `npm run mcp:check` – build + real STDIO connection test (lists tools, calls server_status)

## Folder map
- `src/index.ts` – entry point (starts STDIO transport)
- `src/server/` – MCP server creation and tool registration
- `src/tools/` – MCP tool definitions (Zod schemas + handler, thin)
- `src/services/` – business logic (research, scripts, SEO, analytics)
- `src/providers/` – external API clients (YouTube Data v3, YouTube Analytics, AI/video providers)
- `src/auth/` – Google OAuth 2.0
- `src/database/` – local storage (files under `data/`)
- `src/workflows/` – multi-step pipelines (idea → script → video → publish)
- `src/config/env.ts` – loads `.env`, Zod validation, optional integrations (`requireIntegration`)
- `src/utils/` – logger, helpers (`utils/config.ts` is deprecated, safe to delete)
- `src/types/` – shared TypeScript types

## Detailed rules and docs
Rules in `.claude/rules/` load automatically every session (architecture, security, youtube-content).
Docs: `docs/ARCHITECTURE.md`, `docs/SETUP.md`, `docs/ENVIRONMENT.md`, `docs/CLAUDE-CODE.md`, `docs/API-INTEGRATIONS.md`, `docs/WORKFLOWS.md`, `docs/SECURITY.md`.

## Current phase
Configuration only. Do not implement YouTube features until Aqsa approves.

## Hard rules (short; details in `.claude/rules/`)
- MCP: proper Zod tool schemas, structured outputs, graceful errors, never fake success. Keep tools, services and providers separate. Local STDIO transport; log to **stderr** only.
- YouTube: official Google OAuth 2.0, YouTube Data API v3 and YouTube Analytics API. Respect quotas. Verify the authenticated channel identity.
- Never upload or publish without Aqsa's explicit approval. Never delete content without her approval.
- Security: never hardcode API keys, never expose secrets in logs, never commit `.env`, protect user data, confirm before sensitive operations.

## Git rules
- Never commit automatically. Never push automatically.
- Never overwrite README.md without permission.
- Never delete existing project files without permission.
- Always explain changes before a major refactor.
