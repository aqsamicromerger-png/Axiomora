#!/usr/bin/env node
// `npm run package:check -- content/2026-12-16/package.json`
// Validates a video package before it is committed. Prints every problem, exits 1 if any.
// `npm run package:check -- --schema` prints the JSON Schema instead.
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { PackageError, parseVideoPackage, videoPackageSchema } from "./content/videoPackage.js";

const arg = process.argv[2];
if (arg === "--schema") {
  process.stdout.write(`${JSON.stringify(z.toJSONSchema(videoPackageSchema, { io: "input" }), null, 2)}\n`);
} else if (!arg) {
  process.stderr.write("Usage: npm run package:check -- <path/to/package.json>\n");
  process.exitCode = 1;
} else {
  try {
    const pkg = parseVideoPackage(JSON.parse(await readFile(arg, "utf8")));
    const words = pkg.scenes.reduce((n, s) => n + s.narration.split(/\s+/).filter(Boolean).length, 0);
    process.stdout.write(
      `OK: "${pkg.title}" (${pkg.date}), ${pkg.scenes.length} scenes, ${words} words ≈ ${(words / 150).toFixed(1)} min, ${pkg.sources.length} sources\n`,
    );
  } catch (error) {
    process.stderr.write(`${error instanceof PackageError || error instanceof SyntaxError ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
