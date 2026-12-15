# Setup (Windows, step by step)

## 1. Install tools
- **Node.js 20 or newer** (LTS) from https://nodejs.org. Check with `node -v`.
- **VS Code** and **Claude Code**.

## 2. Open the project
VS Code → File → Open Folder → `Desktop\Axiomora\AXIOMORA-MCP`. Open the terminal with Ctrl + `.

## 3. One-time setup
```
npm run setup
```
Creates `.claude/`, `.mcp.json` and `.env` from the copies in `setup/`. It never overwrites a file that already exists. (Claude could not write these three remotely, which is a safety rule.)

## 4. Install, build, test
```
npm install
npm run build
npm test
```
`npm install` downloads: `@modelcontextprotocol/sdk`, `zod`, `dotenv` (runtime) and `typescript`, `tsx`, `vitest`, `@types/node` (development only).

## 5. Connect Claude Code
Run `npm run mcp:check` (should print PASS), then follow `docs/CLAUDE-CODE.md` (trust prompt, approving the server, checking with `/mcp`).
`.mcp.json` runs `dist/index.js`, so run `npm run build` again after any code change.

## 6. Google Cloud (later, before YouTube features)
1. Create a project at https://console.cloud.google.com.
2. Enable **YouTube Data API v3** and **YouTube Analytics API**.
3. Configure the OAuth consent screen (External, add yourself as a test user).
4. Create an **OAuth client ID** of type **Desktop app**.
5. Put the client ID and secret in `.env` (never in code, never in chat). All variables are explained in `docs/ENVIRONMENT.md`.
6. Put your channel ID in `YOUTUBE_CHANNEL_ID` (YouTube Studio → Settings → Channel → Advanced settings).

## Troubleshooting
- Server not listed in Claude: check you started `claude` in this folder and ran `npm run build`.
- `server_status` shows `false` for integrations: `.env` values are empty, which is expected until step 6.
