import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { isValidToken, parseTokenHashes } from "../auth/mcpToken.js";
import type { Env } from "../config/env.js";
import { checkDatabase, type Pool } from "../database/pool.js";
import { logger } from "../utils/logger.js";
import { createServer, SERVER_NAME, SERVER_VERSION } from "./createServer.js";
import { publisherFor, videoSettingsFor } from "./publisher.js";
import { videoView, type PublisherGetter } from "../tools/videoTools.js";
import { listVideos } from "../database/videoStore.js";
import { approveAndSchedule } from "../workflows/youtubePublish.js";
import { z } from "zod";

export type HttpAppDeps = {
  env: Env;
  pool: Pool | null;
  /** Override for tests; defaults to the real YouTube client when configured. */
  getPublisher?: PublisherGetter | null;
};

function jsonRpcError(res: Response, status: number, message: string): void {
  res.status(status).json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null });
}

/**
 * Cloud HTTP app:
 *   GET  /health  liveness (no database call, used by Railway's health check)
 *   GET  /ready   readiness (checks the database)
 *   POST /mcp     remote MCP, Streamable HTTP, stateless, bearer token required
 *   GET  /api/videos                 dashboard: recent daily videos (bearer token)
 *   POST /api/videos/:date/approve   dashboard: approve one video, body {"confirm": true} (bearer token)
 */
export function createHttpApp({ env, pool, getPublisher }: HttpAppDeps): express.Express {
  const app = express();
  const publisher = getPublisher !== undefined ? getPublisher : publisherFor(env, () => pool, "mcp-http");
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // Railway sits in front of the app

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    const started = Date.now();
    // Logs method, path and status only: never headers, bodies or tokens.
    res.on("finish", () => {
      if (req.path !== "/health") logger.info(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms`);
    });
    next();
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", name: SERVER_NAME, version: SERVER_VERSION });
  });

  app.get("/ready", async (_req, res) => {
    if (!pool) {
      res.status(503).json({ status: "not_ready", database: "not_configured" });
      return;
    }
    const ok = await checkDatabase(pool);
    res.status(ok ? 200 : 503).json({ status: ok ? "ready" : "not_ready", database: ok ? "ok" : "unreachable" });
  });

  const allowed = parseTokenHashes(env.MCP_TOKEN_SHA256);
  const requireToken = (req: Request, res: Response, next: NextFunction) => {
    if (allowed.length === 0) {
      jsonRpcError(res, 503, "Remote MCP is disabled: MCP_TOKEN_SHA256 is not set on the server.");
      return;
    }
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!isValidToken(token, allowed)) {
      res.setHeader("WWW-Authenticate", 'Bearer realm="axiomora-mcp"');
      jsonRpcError(res, 401, "Unauthorized");
      return;
    }
    next();
  };

  const limiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false });

  app.post("/mcp", limiter, requireToken, express.json({ limit: "1mb" }), async (req, res) => {
    // Stateless: a fresh server + transport per request, nothing kept in memory between calls.
    const server = createServer({ getPool: () => pool, getPublisher: publisher, videoSettings: videoSettingsFor(env) });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      logger.error("MCP request failed", error);
      if (!res.headersSent) jsonRpcError(res, 500, "Internal server error");
    }
  });

  // Dashboard API (the Vercel dashboard calls these from its server, never from the browser)
  const settings = videoSettingsFor(env);
  app.get("/api/videos", limiter, requireToken, async (req, res) => {
    if (!pool || !settings.channelId) {
      res.status(503).json({ error: "not_configured" });
      return;
    }
    const limit = z.coerce.number().int().min(1).max(60).catch(14).parse(req.query.limit);
    const videos = (await listVideos(pool, settings.channelId, limit)).map(videoView);
    res.json({ videos, publishTime: settings.publishTime, timeZone: settings.timeZone, autoPublish: env.AUTO_PUBLISH });
  });

  const approveBody = z.object({ confirm: z.literal(true), approvedBy: z.string().min(1).max(60).default("dashboard") });
  app.post("/api/videos/:date/approve", limiter, requireToken, express.json({ limit: "10kb" }), async (req, res) => {
    const date = String(req.params.date);
    const body = approveBody.safeParse(req.body ?? {});
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !body.success) {
      res.status(400).json({ error: "bad_request", message: 'Send {"confirm": true} and a date like 2026-12-16' });
      return;
    }
    if (!publisher) {
      res.status(503).json({ error: "not_configured", message: "YouTube is not configured on this server" });
      return;
    }
    try {
      const deps = await publisher();
      const video = await approveAndSchedule(deps, {
        runDate: date,
        confirm: true,
        approvedBy: `dashboard:${body.data.approvedBy}`,
        publishTime: settings.publishTime,
        timeZone: settings.timeZone,
      });
      res.json({ video: videoView(video) });
    } catch (error) {
      // Workflow errors are written for Aqsa (no secrets): safe to show
      res.status(409).json({ error: "approve_failed", message: error instanceof Error ? error.message : "failed" });
    }
  });

  // Stateless server: no SSE stream to open and no session to delete.
  app.all("/mcp", limiter, (_req, res) => {
    res.setHeader("Allow", "POST");
    jsonRpcError(res, 405, "Method not allowed. Use POST.");
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  // Last-resort error handler: generic message, details only in the server log.
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (error as { status?: number }).status ?? 500;
    if (status >= 500) logger.error("Unhandled HTTP error", error);
    res.status(status).json({ error: status === 413 ? "payload_too_large" : status === 400 ? "bad_request" : "internal_error" });
  });

  return app;
}
