// One-time setup: copies Claude config from setup/ into place.
// It never overwrites a file that already exists.
import { copyFileSync, existsSync, readdirSync, statSync, mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const created = [];
const skipped = [];

function copyIfMissing(from, to) {
  if (existsSync(to)) return skipped.push(path.relative(root, to));
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(from, to);
  created.push(path.relative(root, to));
}

function copyTree(fromDir, toDir) {
  for (const name of readdirSync(fromDir)) {
    const from = path.join(fromDir, name);
    const to = path.join(toDir, name);
    if (statSync(from).isDirectory()) copyTree(from, to);
    else copyIfMissing(from, to);
  }
}

copyTree(path.join(root, "setup", "claude"), path.join(root, ".claude"));
copyIfMissing(path.join(root, "setup", "mcp.json"), path.join(root, ".mcp.json"));
copyIfMissing(path.join(root, ".env.example"), path.join(root, ".env"));

// Fix file-name case: docs/architecture.md -> docs/ARCHITECTURE.md (Windows keeps the old case).
const docsDir = path.join(root, "docs");
if (readdirSync(docsDir).includes("architecture.md") && !readdirSync(docsDir).includes("ARCHITECTURE.md")) {
  const tmp = path.join(docsDir, "architecture.tmp.md");
  renameSync(path.join(docsDir, "architecture.md"), tmp);
  renameSync(tmp, path.join(docsDir, "ARCHITECTURE.md"));
  created.push("docs/ARCHITECTURE.md (renamed from architecture.md)");
}

console.log("Created:", created.length ? "\n  " + created.join("\n  ") : "nothing");
if (skipped.length) console.log("Already existed (left unchanged):\n  " + skipped.join("\n  "));
