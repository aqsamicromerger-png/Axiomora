---
name: youtube-research
description: Research current AI developments, trending topics, competitor videos and content gaps for AXIOMORA, with real sources. Use before choosing a video idea or writing a script.
---

# YouTube research

Find video opportunities for the AXIOMORA channel (AI education) backed by real, current sources.

## Before you start (every time)
1. Call the MCP tool **`server_status`** (available now). Read `integrations`.
2. Only use an integration whose state is `enabled`. If it is `disabled` or `incomplete`, say so plainly, name the missing variables, point to `docs/ENVIRONMENT.md`, and continue with what does work.
3. Never say an external service is connected unless `server_status` shows it `enabled` **and** a real call in this session succeeded.

## Tools
| Tool | Status | Use for |
|---|---|---|
| `server_status` (MCP) | Available | Check which integrations are on |
| Claude Code `WebSearch`, `WebFetch` | Available | News, announcements, papers, competitor pages |
| `youtube_search_videos` (MCP) | **Planned, not available yet** | Trending/competitor videos via YouTube Data API v3 (`search.list`, own quota bucket) |
| `youtube_get_video_stats` (MCP) | **Planned, not available yet** | Views/likes for competitor videos (`videos.list`) |
| `ideas_list_past` / `ideas_save` (MCP) | **Planned, not available yet** | Read/write idea history in `data/` to avoid repeats |

If a planned tool is missing, do the step with WebSearch/WebFetch and say which data you could not get.
Business logic for these tools belongs in `src/services/` (research, ideas) and API calls in `src/providers/`. Do not re-implement it inside the skill.

## Workflow
1. **Clarify**: topic or area, audience level (beginner/intermediate), format (long-form or Short), time window (default: last 30 days).
2. **Current developments**: search official sources first (company blogs, release notes, papers, reputable news). Record title, publisher, date, URL for every fact.
3. **Trends**: what people are searching and watching now. Note signals and where they came from.
4. **Competitors**: 5–10 recent videos on the topic. Note title, channel, publish date, angle, and what they missed.
5. **Gaps**: angles that are under-served, outdated, or confusing in existing videos.
6. **Repeat check**: compare against past AXIOMORA ideas (planned tool; until then ask Aqsa or check `data/`).
7. **Score ideas** 1–5 on: relevance now, audience interest, gap size, AXIOMORA fit, evidence strength.
8. **Hand off**: the chosen idea + sources go to the `script-writer` skill.

## Rules
- Never invent news, numbers, dates or sources. If you cannot verify something, write "unverified" and leave it out of recommendations.
- Prefer primary sources. Note the date of every source; flag anything older than 6 months for fast-moving topics.
- Respect quotas: avoid repeated `search.list` calls.

## Expected output
```markdown
## Research: <topic> (<date>)
### Key developments
- <fact> — <publisher>, <date> — <URL>
### Competitor videos
| Title | Channel | Date | Angle | Gap |
### Video ideas
| # | Working title | Angle | Target keyword | Score (/25) | Why now | Sources |
### Recommendation
<best idea, 2–3 sentences>
### Could not verify / missing data
- <item and reason, e.g. "YouTube search tool not available yet">
```

## Example
Request: "Find 3 video ideas about AI coding agents for beginners."
Good answer: three ideas, each tied to dated, linked sources, a competitor table, a clear recommendation, and a note that YouTube trend data came from web search because the YouTube tool is not built yet.
