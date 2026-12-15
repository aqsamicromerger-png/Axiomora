/**
 * Database migrations, applied in order by `npm run migrate` (Railway pre-deploy step).
 * Kept as TypeScript strings so they ship inside dist/ with no copy step.
 * NEVER edit a migration that has been applied in production: add a new one instead.
 *
 * Everything lives in the "axiomora" schema, which Supabase does not expose through its
 * public Data API, and every table has Row Level Security switched on with no policies,
 * so the anon/authenticated keys can read nothing. The server connects as the database
 * owner, which RLS does not restrict.
 */
export type Migration = { id: string; sql: string };

export const migrations: Migration[] = [
  {
    id: "001_jobs_daily_runs_audit",
    sql: `
create schema if not exists axiomora;

create table axiomora.jobs (
  id              uuid primary key default gen_random_uuid(),
  type            text not null check (type ~ '^[a-z][a-z0-9_]{1,62}$'),
  payload         jsonb not null default '{}'::jsonb,
  status          text not null default 'queued'
                  check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  priority        integer not null default 0,
  attempts        integer not null default 0 check (attempts >= 0),
  max_attempts    integer not null default 3 check (max_attempts between 1 and 10),
  run_after       timestamptz not null default now(),
  locked_at       timestamptz,
  locked_by       text,
  progress        integer not null default 0 check (progress between 0 and 100),
  last_error      text,
  result          jsonb,
  idempotency_key text unique,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  finished_at     timestamptz
);
create index jobs_claim_idx on axiomora.jobs (priority desc, run_after, created_at) where status = 'queued';
create index jobs_running_idx on axiomora.jobs (locked_at) where status = 'running';

create table axiomora.daily_runs (
  id          uuid primary key default gen_random_uuid(),
  channel_id  text not null,
  run_date    date not null,
  status      text not null default 'scheduled'
              check (status in ('scheduled', 'running', 'awaiting_approval', 'done', 'failed', 'skipped')),
  job_id      uuid references axiomora.jobs(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (channel_id, run_date)
);

create table axiomora.audit_log (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  actor   text not null,
  action  text not null,
  target  text,
  detail  jsonb not null default '{}'::jsonb
);
create index audit_log_at_idx on axiomora.audit_log (at desc);

alter table axiomora.jobs enable row level security;
alter table axiomora.daily_runs enable row level security;
alter table axiomora.audit_log enable row level security;
`,
  },
  {
    id: "002_oauth_tokens_videos",
    sql: `
-- One row per connected Google account. The refresh token is AES-256-GCM encrypted
-- with ENCRYPTION_KEY (see src/auth/tokenCrypto.ts); the key is never stored here.
create table axiomora.oauth_tokens (
  provider                 text not null check (provider in ('google')),
  channel_id               text not null,
  refresh_token_encrypted  text not null,
  scopes                   text not null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  primary key (provider, channel_id)
);

-- One video per channel per day. The unique key is what stops a retry from uploading twice.
create table axiomora.videos (
  id                uuid primary key default gen_random_uuid(),
  channel_id        text not null,
  run_date          date not null,
  status            text not null default 'uploading'
                    check (status in ('uploading', 'uploaded', 'scheduled', 'published', 'failed')),
  youtube_video_id  text unique,
  title             text not null,
  privacy_status    text,
  publish_at        timestamptz,
  approved_by       text,
  approved_at       timestamptz,
  last_error        text,
  detail            jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (channel_id, run_date)
);

alter table axiomora.oauth_tokens enable row level security;
alter table axiomora.videos enable row level security;
`,
  },
];
