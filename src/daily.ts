#!/usr/bin/env node
// Daily pipeline commands, run by GitHub Actions (see .github/workflows/daily-video.yml):
//   node dist/daily.js build   --package <package.json> --out <dir>
//   node dist/daily.js upload  --package <package.json> --out <dir>
//   node dist/daily.js approve --date YYYY-MM-DD --confirm
//   node dist/daily.js check   --date YYYY-MM-DD
//   node dist/daily.js status  --date YYYY-MM-DD   (database only: is there already a video for that day?)
// Each command prints one JSON line on stdout (for the job summary) and logs to stderr.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { getEnv, requireIntegration, type Env } from "./config/env.js";
import { createPool } from "./database/pool.js";
import { getVideo } from "./database/videoStore.js";
import { openYouTube } from "./auth/youtubeSession.js";
import { parseVideoPackage } from "./content/videoPackage.js";
import { buildVideo } from "./workflows/buildVideo.js";
import { approveAndSchedule, checkPublished, uploadDailyVideo } from "./workflows/youtubePublish.js";
import { logger } from "./utils/logger.js";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    package: { type: "string" },
    out: { type: "string", default: "out" },
    date: { type: "string" },
    confirm: { type: "boolean", default: false },
  },
});
const command = positionals[0];
const env = getEnv();

async function loadPackage() {
  if (!values.package) throw new Error("--package is required");
  return parseVideoPackage(JSON.parse(await readFile(values.package, "utf8")));
}

function buildConfig(e: Env) {
  requireIntegration(e, "tts");
  return {
    tts: { pythonPath: e.KOKORO_PYTHON, modelPath: e.KOKORO_MODEL!, voicesPath: e.KOKORO_VOICES!, voice: e.KOKORO_VOICE, speed: 1 },
    render: {
      ffmpegPath: e.FFMPEG_PATH,
      fontRegular: path.join(e.FONT_DIR, "Inter-Regular.otf"),
      fontBold: path.join(e.FONT_DIR, "Inter-Bold.otf"),
      fontItalic: path.join(e.FONT_DIR, "Inter-Italic.otf"),
      scenePause: 0.6,
      threads: 0,
    },
    ffprobePath: e.FFPROBE_PATH,
  };
}

async function withYouTube<T>(fn: (deps: Parameters<typeof uploadDailyVideo>[0]) => Promise<T>): Promise<T> {
  requireIntegration(env, "database");
  const pool = createPool(env);
  try {
    const { api, channelId } = await openYouTube(env, pool);
    return await fn({ pool, api, channelId, actor: "github-actions" });
  } finally {
    await pool.end();
  }
}

function requireDate(): string {
  if (!values.date || !/^\d{4}-\d{2}-\d{2}$/.test(values.date)) throw new Error("--date YYYY-MM-DD is required");
  return values.date;
}

async function main(): Promise<unknown> {
  switch (command) {
    case "build": {
      const pkg = await loadPackage();
      const built = await buildVideo(buildConfig(env), pkg, values.out!, async (p) => logger.info(`build ${p}%`));
      await writeFile(path.join(values.out!, "description.txt"), built.description);
      await writeFile(path.join(values.out!, "build.json"), JSON.stringify(built, null, 2));
      return { command, date: pkg.date, video: built.videoFile, seconds: built.check.durationSeconds, timings: built.timings };
    }
    case "upload": {
      const pkg = await loadPackage();
      const built = JSON.parse(await readFile(path.join(values.out!, "build.json"), "utf8")) as {
        videoFile: string;
        thumbnailFile: string;
        description: string;
      };
      return withYouTube(async (deps) => {
        const result = await uploadDailyVideo(deps, { pkg, ...built });
        if (result.outcome === "uploaded" && env.AUTO_PUBLISH) {
          // Only when Aqsa has switched AUTO_PUBLISH on; the default waits for her approval
          const scheduled = await approveAndSchedule(deps, {
            runDate: pkg.date,
            confirm: true,
            approvedBy: "auto-publish",
            publishTime: env.PUBLISH_TIME,
            timeZone: env.APP_TIMEZONE,
          });
          return { command, outcome: "uploaded_and_scheduled", video: scheduled };
        }
        return { command, ...result };
      });
    }
    case "approve": {
      const runDate = requireDate();
      if (!values.confirm) throw new Error("Approval needs --confirm");
      return withYouTube(async (deps) => ({
        command,
        video: await approveAndSchedule(deps, {
          runDate,
          confirm: true,
          approvedBy: process.env.GITHUB_ACTOR ? `github:${process.env.GITHUB_ACTOR}` : "cli",
          publishTime: env.PUBLISH_TIME,
          timeZone: env.APP_TIMEZONE,
        }),
      }));
    }
    case "check": {
      const runDate = requireDate();
      return withYouTube(async (deps) => ({ command, video: await checkPublished(deps, runDate) }));
    }
    case "status": {
      const runDate = requireDate();
      requireIntegration(env, "database");
      requireIntegration(env, "youtube");
      const pool = createPool(env);
      try {
        const video = await getVideo(pool, env.YOUTUBE_CHANNEL_ID!, runDate);
        return { command, date: runDate, uploaded: !!video?.youtubeVideoId, video };
      } finally {
        await pool.end();
      }
    }
    default:
      throw new Error("Usage: daily.js build|upload|approve|check|status (see the comment at the top of src/daily.ts)");
  }
}

try {
  process.stdout.write(`${JSON.stringify(await main())}\n`);
} catch (error) {
  logger.error(`daily ${command ?? ""} failed`, error);
  process.exitCode = 1;
}
