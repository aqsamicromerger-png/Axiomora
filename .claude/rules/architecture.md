# Architecture rules

- Layers, top to bottom: **tools → workflows → services → providers**. A layer only calls the layer below it.
  - `tools/`: MCP tool schema (Zod) + a thin handler. No API calls here.
  - `workflows/`: multi-step pipelines that combine services (e.g. idea → script → SEO).
  - `services/`: business logic, testable without network.
  - `providers/`: the only place that talks to external APIs (YouTube Data API v3, YouTube Analytics API, AI/video APIs).
- Use the official `@modelcontextprotocol/sdk`. Transport: STDIO.
- Every tool: Zod input schema, structured output (`structuredContent` + text), graceful errors with `isError: true`. Never fake success.
- Keep functions small; one responsibility per file.
- Config comes from `src/config/env.ts` (`getEnv()`, `requireIntegration()`), never from `process.env` scattered around. Every integration is optional.
- Log to stderr via `src/utils/logger.ts`. Never `console.log` (it breaks STDIO).
- Every important feature gets a Vitest test in `tests/` and a doc in `docs/`.
- Ask Aqsa before changing an architectural decision.
