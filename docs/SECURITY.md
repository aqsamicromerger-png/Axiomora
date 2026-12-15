# Security

## Secrets
- Live only in `.env` (gitignored). `.env.example` has empty placeholders.
- Loaded and validated by `src/config/env.ts`. Never hardcoded, never logged, never returned by a tool (`server_status` only returns true/false).
- `.claude/settings.json` blocks Claude from reading `.env`, `client_secret*.json`, `token*.json` and `credentials*.json`.
- `.gitignore` excludes `.env*` (except `.env.example`), token/credential files, `data/` and `storage/` content.

## STDIO safety
- The server logs to **stderr** only; stdout carries MCP messages.

## YouTube safety
- Verify the signed-in channel matches `YOUTUBE_CHANNEL_ID` before any write.
- Upload, publish, metadata change and comment actions need Aqsa's explicit approval in chat **and** `confirm: true` in the tool input.
- Deletion of YouTube content is not planned. If ever added, it needs separate approval.
- Uploads default to `private`.

## Claude Code safety
- `.mcp.json` servers need approval on first use in Claude Code.
- `npm install`, `git commit`, `git push` always ask first (settings.json). Claude never commits or pushes automatically.

## Checklist before each feature
- [ ] Inputs validated with Zod
- [ ] No secret in code, logs or tool output
- [ ] Errors return `isError: true`
- [ ] Tests added
- [ ] Docs updated
