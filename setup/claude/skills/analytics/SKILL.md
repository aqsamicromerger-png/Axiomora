---
name: analytics
description: Analyse AXIOMORA YouTube performance (views, watch time, CTR, subscriber growth, retention, traffic sources) with the YouTube Analytics API and recommend improvements. Use for channel or video performance reviews.
---

# Analytics

Explain how AXIOMORA videos are performing and what to do next, using only real numbers from the APIs.

## Before you start (every time)
1. Call the MCP tool **`server_status`** (available now). Read `integrations`.
2. Only use an integration whose state is `enabled`. If it is `disabled` or `incomplete`, say so plainly, name the missing variables, point to `docs/ENVIRONMENT.md`, and continue with what does work.
3. Never say an external service is connected unless `server_status` shows it `enabled` **and** a real call in this session succeeded.

Relevant integration: `youtube` (read-only scope `yt-analytics.readonly`).

## Tools
| Tool | Status | Use for |
|---|---|---|
| `server_status` (MCP) | Available | Check youtube integration |
| `analytics_channel_report` (MCP) | **Planned, not available yet** | YouTube Analytics `reports.query`: views, estimatedMinutesWatched, averageViewDuration, subscribersGained/Lost |
| `analytics_video_report` (MCP) | **Planned, not available yet** | Same metrics per video + audience retention |
| `analytics_traffic_sources` (MCP) | **Planned, not available yet** | Traffic source breakdown |
| `youtube_list_channel_videos` (MCP) | **Planned, not available yet** | Video list via YouTube Data API v3 |

Note: thumbnail impressions and impressions CTR are shown in YouTube Studio; check the API reference before promising them from the API. If a metric is not available, ask Aqsa to copy it from YouTube Studio and say that the number came from her.
Calculations (averages, comparisons) belong in `src/services/`; do not re-implement them in the skill once built.

## Workflow
1. **Scope**: channel or specific video(s); period (default last 28 days vs previous 28).
2. **Collect**: views, watch time (hours), average view duration, average % viewed, CTR (if available), subscribers gained/lost, traffic sources, top videos.
3. **Compare**: each video against the channel median for the same period and its first 7 days.
4. **Diagnose**: low CTR → title/thumbnail; good CTR but low retention → hook/pacing; good retention but low views → topic/SEO/distribution.
5. **Recommend**: 3–5 specific actions, each linked to a number.
6. **Feed back**: winning topics/angles go to `youtube-research` for the next ideas.

## Rules
- Only report numbers returned by the API or given by Aqsa. Say where each number came from.
- Never estimate or fill missing metrics. Write "not available".
- Small numbers (e.g. < 1,000 views) are noisy; say so before drawing conclusions.

## Expected output
```markdown
## Analytics: <channel or video>, <period>
Data source: <YouTube Analytics API / YouTube Studio numbers from Aqsa>
| Metric | This period | Previous | Change |
### Top videos
| Video | Views | Avg view duration | CTR | Subs gained |
### What the data says
- ...
### Recommendations
1. <action> — because <metric>
### Not available
- <metric and reason>
```
