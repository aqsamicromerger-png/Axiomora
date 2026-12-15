# Connect AXIOMORA to Claude Code

## How it works
`.mcp.json` (project root) tells Claude Code to start the server:
```json
{ "mcpServers": { "axiomora": { "type": "stdio", "command": "node", "args": ["${CLAUDE_PROJECT_DIR:-.}/dist/index.js"] } } }
```
- **Entry point:** `src/index.ts` → compiled by `npm run build` to **`dist/index.js`**.
- **Transport:** STDIO. Claude Code runs `node dist/index.js` and talks to it through stdin/stdout. The server logs only to stderr.
- **`${CLAUDE_PROJECT_DIR:-.}`:** Claude Code fills in the project folder, so the path works from any subfolder.
- **Secrets:** the server reads `.env` itself (`src/config/env.ts`). No keys are written in `.mcp.json`.

## Step by step (Windows, VS Code terminal, inside AXIOMORA-MCP)
1. `npm run setup` (once) – creates `.mcp.json`, `.claude/` and `.env`.
2. `npm install`
3. `npm run mcp:check` – builds, starts the real server over STDIO, lists tools, calls `server_status`. You should see `PASS`.
4. `claude mcp list` – should show `axiomora ... ⏸ Pending approval` the first time.
5. `claude` – start Claude Code in this folder.
   - **Trust prompt:** Claude Code asks whether you trust this folder. Choose **Yes, proceed**.
   - **MCP prompt:** it then asks to approve the project server(s) from `.mcp.json`. Choose to use **axiomora** (or "use all").
6. Type `/mcp` inside Claude Code. You should see **axiomora · connected** (with a ✔). Select it to see its tools (`server_status`).
7. Ask: *"Call the server_status tool."* Claude should show the integration states.

## Troubleshooting
| Problem | Fix |
|---|---|
| `/mcp` shows failed | Run `npm run mcp:check`; it prints the server's error message |
| `dist/index.js not found` | Run `npm run build` |
| Configuration error at startup | Fix the variable named in the message in `.env` |
| Rejected the prompt by mistake | `claude mcp reset-project-choices`, then start `claude` again |
| Code changed but tool did not | `npm run build`, then in Claude Code `/mcp` → axiomora → reconnect |
