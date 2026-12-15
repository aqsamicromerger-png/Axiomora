import { config as loadDotenv } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";

/**
 * Environment configuration for AXIOMORA.
 *
 * - App settings (NODE_ENV, PORT) always exist, with safe defaults.
 * - Every external integration is OPTIONAL and switched on simply by filling its variables.
 * - An integration with only some variables filled is reported as "incomplete" with the missing names.
 * - Error messages contain variable NAMES only, never values.
 */

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** Loads .env from the project root into process.env (existing process.env values win). */
export function loadDotenvFile(file = path.join(projectRoot, ".env")): void {
  loadDotenv({ path: file, quiet: true });
}

/** Empty string or whitespace → undefined, so "KEY=" counts as "not set". */
const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const optionalUrl = optionalString.pipe(z.url({ message: "must be a full URL, e.g. http://localhost:3000/oauth2callback" }).optional());

const optionalEncryptionKey = optionalString.pipe(
  z.string().regex(/^[0-9a-fA-F]{64}$/, "must be 64 hex characters (see .env.example for how to generate)").optional(),
);

const optionalDatabaseUrl = optionalString.pipe(
  z.string().regex(/^[a-zA-Z][a-zA-Z0-9+.-]*:/, "must start with a scheme, e.g. file:./data/axiomora.db").optional(),
);

const optionalTokenHashes = optionalString.pipe(
  z
    .string()
    .regex(
      /^[0-9a-f]{64}(,[0-9a-f]{64})*$/,
      "must be one or more lowercase SHA-256 hashes (64 hex characters), separated by commas (see docs/DEPLOYMENT.md)",
    )
    .optional(),
);

const timezone = optionalString.pipe(
  z
    .string()
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, "must be an IANA timezone such as Asia/Karachi")
    .default("Asia/Karachi"),
);

const positiveInt = (fallback: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.coerce.number({ message: `must be a whole number between 1 and ${max}` }).int().min(1).max(max).default(fallback),
  );

export const envSchema = z.object({
  // Application
  NODE_ENV: optionalString.pipe(z.enum(["development", "test", "production"]).default("development")),
  PORT: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.coerce.number({ message: "must be a whole number between 1 and 65535" }).int().min(1).max(65535).default(3000),
  ),
  // YouTube / Google
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  GOOGLE_REDIRECT_URI: optionalUrl,
  YOUTUBE_CHANNEL_ID: optionalString.pipe(
    z.string().regex(/^UC[0-9A-Za-z_-]{22}$/, "must look like UCxxxxxxxxxxxxxxxxxxxxxx (24 characters)").optional(),
  ),
  // AI providers
  OPENAI_API_KEY: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  // Video generation
  VIDEO_PROVIDER_API_KEY: optionalString,
  VOICE_PROVIDER_API_KEY: optionalString,
  // Research
  SEARCH_API_KEY: optionalString,
  // Database
  DATABASE_URL: optionalDatabaseUrl,
  /** disable = local Postgres only; require = encrypted (default for remote hosts); verify-full = encrypted + certificate check with DATABASE_SSL_CA. */
  DATABASE_SSL: optionalString.pipe(z.enum(["disable", "require", "verify-full"]).optional()),
  DATABASE_SSL_CA: optionalString,
  // Security
  ENCRYPTION_KEY: optionalEncryptionKey,
  // Cloud: remote MCP endpoint (only hashes are stored on the server, never the token itself)
  MCP_TOKEN_SHA256: optionalTokenHashes,
  PUBLIC_BASE_URL: optionalUrl,
  APP_TIMEZONE: timezone,
  // Cloud: Cloudflare R2 storage (S3-compatible API)
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET: optionalString,
  /** Optional override, e.g. for a local S3-compatible test server. Normally left empty. */
  R2_ENDPOINT: optionalUrl,
  // Cloud: background runner (Railway Cron)
  RUNNER_MAX_MINUTES: positiveInt(12, 60),
  FFMPEG_PATH: optionalString.pipe(z.string().default("ffmpeg")),
  FFPROBE_PATH: optionalString.pipe(z.string().default("ffprobe")),
  // Daily video pipeline (GitHub Actions)
  /** Local time (APP_TIMEZONE) at which an approved video goes public. */
  PUBLISH_TIME: optionalString.pipe(
    z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must be HH:MM in 24-hour time, e.g. 17:00").default("17:00"),
  ),
  /** false (default) = every video waits for Aqsa's approval. true = schedule automatically after upload. */
  AUTO_PUBLISH: optionalString.pipe(z.enum(["true", "false"]).default("false")).transform((v) => v === "true"),
  KOKORO_MODEL: optionalString,
  KOKORO_VOICES: optionalString,
  KOKORO_VOICE: optionalString.pipe(z.string().regex(/^[a-z]{2}_[a-z]+$/, "must be a Kokoro voice id such as af_heart").default("af_heart")),
  KOKORO_PYTHON: optionalString.pipe(z.string().default("python3")),
  FONT_DIR: optionalString.pipe(z.string().default("/usr/share/fonts/opentype/inter")),
});

export type Env = z.infer<typeof envSchema>;
export type EnvKey = keyof Env;

/** Each integration lists the variables it needs. Fill all of them to enable it. */
export const INTEGRATIONS = {
  youtube: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI", "YOUTUBE_CHANNEL_ID", "ENCRYPTION_KEY"],
  tts: ["KOKORO_MODEL", "KOKORO_VOICES"],
  openai: ["OPENAI_API_KEY"],
  anthropic: ["ANTHROPIC_API_KEY"],
  video: ["VIDEO_PROVIDER_API_KEY"],
  voice: ["VOICE_PROVIDER_API_KEY"],
  search: ["SEARCH_API_KEY"],
  database: ["DATABASE_URL"],
  storage: ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"],
  remote_mcp: ["MCP_TOKEN_SHA256"],
} as const satisfies Record<string, readonly EnvKey[]>;

export type IntegrationName = keyof typeof INTEGRATIONS;
export type IntegrationState = "enabled" | "disabled" | "incomplete";
export type IntegrationStatus = { state: IntegrationState; missing: string[] };

export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvError";
  }
}

/** Validates raw environment values. Throws EnvError listing variable names and the problem (never values). */
export function parseEnv(raw: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(raw);
  if (result.success) return result.data;
  const lines = result.error.issues.map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`);
  throw new EnvError(`Invalid environment variables in .env:\n${lines.join("\n")}`);
}

export function getIntegrationStatus(env: Env, name: IntegrationName): IntegrationStatus {
  const keys = INTEGRATIONS[name];
  const missing = keys.filter((key) => env[key] === undefined);
  if (missing.length === 0) return { state: "enabled", missing: [] };
  if (missing.length === keys.length && name !== "youtube") return { state: "disabled", missing: [...missing] };
  // youtube: ENCRYPTION_KEY alone does not mean the user started configuring YouTube
  const googleKeys = keys.filter((k) => k !== "ENCRYPTION_KEY");
  if (name === "youtube" && googleKeys.every((k) => env[k] === undefined)) {
    return { state: "disabled", missing: [...missing] };
  }
  return { state: "incomplete", missing: [...missing] };
}

export function getAllIntegrationStatus(env: Env): Record<IntegrationName, IntegrationStatus> {
  const names = Object.keys(INTEGRATIONS) as IntegrationName[];
  return Object.fromEntries(names.map((n) => [n, getIntegrationStatus(env, n)])) as Record<
    IntegrationName,
    IntegrationStatus
  >;
}

/**
 * Call this at the start of any feature that needs an integration.
 * Throws a clear EnvError naming the missing variables if it is not fully configured.
 */
export function requireIntegration(env: Env, name: IntegrationName): void {
  const status = getIntegrationStatus(env, name);
  if (status.state === "enabled") return;
  throw new EnvError(
    `The "${name}" integration is not configured. Add these to .env: ${status.missing.join(", ")}. ` +
      `See docs/ENVIRONMENT.md for where to get them.`,
  );
}

let cached: Env | undefined;

/** Loads .env once, validates it and caches the result. */
export function getEnv(): Env {
  if (!cached) {
    loadDotenvFile();
    cached = parseEnv(process.env);
  }
  return cached;
}

/** For tests only. */
export function resetEnvCache(): void {
  cached = undefined;
}
