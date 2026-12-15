import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { isValidToken, parseTokenHashes } from "../auth/mcpToken.js";
import type { Env } from "../config/env.js";
import { checkDatabase, type Pool } from "../database/pool.js";
import { logger } from "../utils/logger.js";
import { createServer, SERVER_NAME, SERVER_VERSION } from "./createServer.js";

export type HttpAppDeps = { env: Env; pool: Pool | null };

function jsonRpcError(res: Response, status: number, message: string): void {
  res.status(status).json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null });
}

/**
 * Cloud HTTP app:
 *   GET  /health  liveness (no database call, used by Railway's health check)
 *   GET  /ready   readiness (checks the database)
 *   POST /mcp     remote MCP, Streamable HTTP, stateless, bearer token required
 */
export function createHttpApp({ env, pool }: HttpAppDeps): express.Express {
  const app = express();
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
    const server = createServer({ getPool: () => pool });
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
