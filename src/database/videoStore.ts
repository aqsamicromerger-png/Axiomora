import type { Pool } from "./pool.js";

export type VideoStatus = "uploading" | "uploaded" | "scheduled" | "published" | "failed";

export type VideoRecord = {
  id: string;
  channelId: string;
  runDate: string;
  status: VideoStatus;
  youtubeVideoId: string | null;
  title: string;
  privacyStatus: string | null;
  publishAt: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  lastError: string | null;
  updatedAt: string;
};

type Row = {
  id: string;
  channel_id: string;
  run_date: string;
  status: VideoStatus;
  youtube_video_id: string | null;
  title: string;
  privacy_status: string | null;
  publish_at: Date | null;
  approved_by: string | null;
  approved_at: Date | null;
  last_error: string | null;
  updated_at: Date;
};

const COLUMNS = `id, channel_id, to_char(run_date, 'YYYY-MM-DD') as run_date, status, youtube_video_id, title,
  privacy_status, publish_at, approved_by, approved_at, last_error, updated_at`;

function toRecord(r: Row): VideoRecord {
  return {
    id: r.id,
    channelId: r.channel_id,
    runDate: r.run_date,
    status: r.status,
    youtubeVideoId: r.youtube_video_id,
    title: r.title,
    privacyStatus: r.privacy_status,
    publishAt: r.publish_at?.toISOString() ?? null,
    approvedBy: r.approved_by,
    approvedAt: r.approved_at?.toISOString() ?? null,
    lastError: r.last_error,
    updatedAt: r.updated_at.toISOString(),
  };
}

export async function getVideo(pool: Pool, channelId: string, runDate: string): Promise<VideoRecord | null> {
  const { rows } = await pool.query<Row>(
    `select ${COLUMNS} from axiomora.videos where channel_id = $1 and run_date = $2`,
    [channelId, runDate],
  );
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function listVideos(pool: Pool, channelId: string, limit = 14): Promise<VideoRecord[]> {
  const { rows } = await pool.query<Row>(
    `select ${COLUMNS} from axiomora.videos where channel_id = $1 order by run_date desc limit $2`,
    [channelId, Math.min(Math.max(limit, 1), 100)],
  );
  return rows.map(toRecord);
}

/**
 * Reserves the day's upload slot. Returns the new row, or null when a row already exists
 * (so a second run on the same day never uploads again). A row left in 'failed' with no
 * YouTube id may be retried: it is reset to 'uploading' and returned.
 */
export async function claimUploadSlot(
  pool: Pool,
  channelId: string,
  runDate: string,
  title: string,
): Promise<VideoRecord | null> {
  const { rows } = await pool.query<Row>(
    `insert into axiomora.videos (channel_id, run_date, title) values ($1, $2, $3)
     on conflict (channel_id, run_date) do update
       set status = 'uploading', title = excluded.title, last_error = null, updated_at = now()
       where axiomora.videos.status = 'failed' and axiomora.videos.youtube_video_id is null
     returning ${COLUMNS}`,
    [channelId, runDate, title],
  );
  return rows[0] ? toRecord(rows[0]) : null;
}

export async function updateVideo(
  pool: Pool,
  id: string,
  fields: Partial<{
    status: VideoStatus;
    youtubeVideoId: string;
    privacyStatus: string;
    publishAt: string | null;
    approvedBy: string;
    approvedAt: string;
    lastError: string | null;
  }>,
): Promise<VideoRecord> {
  const map: Record<string, string> = {
    status: "status",
    youtubeVideoId: "youtube_video_id",
    privacyStatus: "privacy_status",
    publishAt: "publish_at",
    approvedBy: "approved_by",
    approvedAt: "approved_at",
    lastError: "last_error",
  };
  const sets: string[] = [];
  const values: unknown[] = [id];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    values.push(value);
    sets.push(`${map[key]} = $${values.length}`);
  }
  const { rows } = await pool.query<Row>(
    `update axiomora.videos set ${[...sets, "updated_at = now()"].join(", ")} where id = $1 returning ${COLUMNS}`,
    values,
  );
  if (!rows[0]) throw new Error(`Video record ${id} not found`);
  return toRecord(rows[0]);
}
