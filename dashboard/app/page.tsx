import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { fetchVideos, type Video, type VideosResponse } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { approve, logout } from "./actions";

export const dynamic = "force-dynamic";

const STATUS_TEXT: Record<Video["status"], string> = {
  uploading: "Uploading",
  uploaded: "Private, waiting for your approval",
  scheduled: "Approved, scheduled",
  published: "Public",
  failed: "Failed",
};

function localTime(iso: string | null, timeZone: string): string {
  if (!iso) return "–";
  return new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export default async function Home({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const cfg = getConfig();
  if (!cfg.ok) {
    return (
      <main>
        <p className="notice bad">Missing Vercel environment variables: {cfg.missing.join(", ")}. See docs/DEPLOYMENT.md.</p>
      </main>
    );
  }
  if (!verifySession((await cookies()).get(SESSION_COOKIE)?.value, cfg.config.DASHBOARD_SESSION_SECRET)) redirect("/login");

  const { ok, error } = await searchParams;
  let data: VideosResponse | null = null;
  let loadError = "";
  try {
    data = await fetchVideos(cfg.config);
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Could not reach the AXIOMORA API";
  }
  const tz = data?.timeZone ?? "Asia/Karachi";
  const today = data?.videos.find((v) => v.runDate === todayIn(tz));

  return (
    <main>
      <header>
        <h1>
          AXIO<span>MORA</span> dashboard
        </h1>
        <form action={logout}>
          <button className="secondary">Sign out</button>
        </form>
      </header>

      {ok && <p className="notice ok">{ok}</p>}
      {error && <p className="notice bad">{error}</p>}
      {loadError && <p className="notice bad">{loadError}. The API may be waking up: reload in a few seconds.</p>}

      {data && (
        <>
          <h2>
            Today ({todayIn(tz)}) · publishes at {data.publishTime} {tz} after approval
            {data.autoPublish ? " · auto-publish is ON" : ""}
          </h2>
          {today ? <TodayCard video={today} timeZone={tz} /> : <div className="card meta">No video for today yet. The daily build runs at 9:00 AM.</div>}

          <h2>History</h2>
          <div className="card">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Publish time</th>
                </tr>
              </thead>
              <tbody>
                {data.videos.map((v) => (
                  <tr key={v.runDate}>
                    <td>{v.runDate}</td>
                    <td>{v.youtubeUrl ? <a href={v.youtubeUrl} target="_blank" rel="noreferrer">{v.title}</a> : v.title}</td>
                    <td><span className={`badge ${v.status}`}>{v.status}</span></td>
                    <td>{localTime(v.publishAt, tz)}</td>
                  </tr>
                ))}
                {data.videos.length === 0 && (
                  <tr>
                    <td colSpan={4} className="meta">No videos yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}

function TodayCard({ video, timeZone }: { video: Video; timeZone: string }) {
  return (
    <div className="card">
      <span className={`badge ${video.status}`}>{STATUS_TEXT[video.status]}</span>
      <div className="title">{video.title}</div>
      <div className="meta">
        <div>YouTube privacy: {video.privacyStatus ?? "–"}</div>
        <div>Publish time: {localTime(video.publishAt, timeZone)}</div>
        {video.approvedAt && <div>Approved {localTime(video.approvedAt, timeZone)} by {video.approvedBy}</div>}
        {video.lastError && <div className="failed">Problem: {video.lastError}</div>}
      </div>
      <div className="actions">
        {video.youtubeUrl && (
          <a className="button" href={video.youtubeUrl} target="_blank" rel="noreferrer">
            Watch the private video in YouTube Studio
          </a>
        )}
      </div>
      {video.status === "uploaded" && (
        <form action={approve} className="actions">
          <input type="hidden" name="date" value={video.runDate} />
          <label className="confirm">
            <input type="checkbox" name="confirm" value="yes" required /> I watched this video and approve publishing it
          </label>
          <button type="submit">Approve and schedule</button>
        </form>
      )}
    </div>
  );
}
