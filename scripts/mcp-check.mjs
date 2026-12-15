// Real connection test: starts the BUILT server (dist/index.js) over STDIO,
// exactly like Claude Code does, then lists tools and calls server_status.
// Prints integration states only (names, never secret values).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = path.join(root, "dist", "index.js");

if (!existsSync(entry)) {
  console.error(`FAIL: ${path.relative(root, entry)} not found. Run "npm run build" first.`);
  process.exit(1);
}

const transport = new StdioClientTransport({ command: process.execPath, args: [entry], cwd: root, stderr: "pipe" });
let serverLog = "";
transport.stderr?.on("data", (chunk) => (serverLog += chunk.toString()));

const client = new Client({ name: "axiomora-mcp-check", version: "1.0.0" });
const timer = setTimeout(() => {
  console.error("FAIL: server did not answer within 10 seconds.\n" + serverLog);
  process.exit(1);
}, 10_000);

try {
  await client.connect(transport);
  const info = client.getServerVersion();
  console.log(`OK  connected to ${info?.name} ${info?.version} over STDIO`);

  const { tools } = await client.listTools();
  console.log(`OK  ${tools.length} tool(s): ${tools.map((t) => t.name).join(", ")}`);

  const result = await client.callTool({ name: "server_status", arguments: {} });
  if (result.isError) throw new Error("server_status returned an error");
  const integrations = result.structuredContent?.integrations ?? {};
  console.log("OK  server_status works. Integrations:");
  for (const [name, s] of Object.entries(integrations)) {
    console.log(`    ${name.padEnd(10)} ${s.state}${s.state === "incomplete" ? `  (missing: ${s.missing.join(", ")})` : ""}`);
  }
  await client.close();
  clearTimeout(timer);
  console.log("PASS");
} catch (error) {
  clearTimeout(timer);
  console.error(`FAIL: ${error instanceof Error ? error.message : error}`);
  if (serverLog) console.error("Server log:\n" + serverLog);
  process.exit(1);
}
