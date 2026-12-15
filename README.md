# AXIOMORA MCP

AI-powered YouTube automation MCP server for the [AXIOMORA channel](https://www.youtube.com/@AXIOMORA-y9r).
Built with TypeScript, Node.js, the official MCP SDK and Zod.

## Quick start
```
npm run setup   # one time: creates .claude/, .mcp.json and .env
npm install
npm run build
npm test
```
Then open the folder with Claude Code; `.mcp.json` registers the `axiomora` server.

## Structure
- `CLAUDE.md` – instructions for Claude
- `.claude/` – rules, skills (research, scripts, video, publishing, analytics) and agents
- `src/` – MCP server code (tools → workflows → services → providers)
- `setup/` + `scripts/setup-claude.mjs` – source copies of the Claude config used by `npm run setup`
- `docs/` – ARCHITECTURE, SETUP, API-INTEGRATIONS, WORKFLOWS, SECURITY
- `tests/` – Vitest tests
- `data/`, `storage/` – local data and generated media (gitignored)

See `docs/SETUP.md` for step-by-step setup and `docs/ARCHITECTURE.md` for how the parts connect.

## Safety
No upload, publish or delete happens without explicit approval. Secrets live only in `.env`, which is never committed.
