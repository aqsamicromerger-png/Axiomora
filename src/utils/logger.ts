/**
 * Logs to stderr only. On STDIO transport, stdout carries MCP messages,
 * so console.log would corrupt the protocol.
 * Never pass secret values to the logger; pass variable NAMES instead.
 */
type Level = "debug" | "info" | "warn" | "error";

function write(level: Level, message: string, detail?: unknown): void {
  const extra = detail instanceof Error ? `\n${detail.message}` : "";
  process.stderr.write(`[${new Date().toISOString()}] ${level.toUpperCase()} ${message}${extra}\n`);
}

export const logger = {
  debug: (m: string, d?: unknown) => write("debug", m, d),
  info: (m: string, d?: unknown) => write("info", m, d),
  warn: (m: string, d?: unknown) => write("warn", m, d),
  error: (m: string, d?: unknown) => write("error", m, d),
};
