# Daily Claude task (research + script) – runs on Aqsa's Claude Pro plan, $0 extra

This is the "brain" of the daily pipeline. It runs as a **Claude Code scheduled task** on
Aqsa's existing Claude Pro subscription (no API key, no API credits). It researches one topic,
writes an original English script for the American female voice (af_heart), and commits a
**video package** to the `content` branch. GitHub Actions does everything after that.

## When it runs

| Time (Pakistan) | UTC | What |
|---|---|---|
| 08:07 | 03:07 | This Claude task writes `content/<date>/package.json` |
| 09:00 | 04:00 | GitHub Actions builds the video and uploads it as PRIVATE |
| any time before 16:50 | | Aqsa watches it and presses Approve (dashboard, GitHub or Claude) |
| 17:00 | 12:00 | YouTube makes the approved video public |

Limits to know: scheduled tasks are a research preview, run at most once an hour, and use the
same usage limits as Aqsa's normal Claude chats. If a day's task does not run, nothing is
uploaded that day (the 9:00 workflow just reports "no package").

## How to set it up (once)

1. Open https://claude.ai/code and choose **Scheduled tasks** → **New task**.
2. Repository: `aqsamicromerger-png/Axiomora`. Schedule: daily, 08:07 Asia/Karachi (03:07 UTC).
3. Paste the prompt below as the task instructions and save.
4. If the task is only allowed to push to `claude/...` branches, use `claude/content` as the
   branch in the prompt and set the GitHub Actions variable `CONTENT_BRANCH` to `claude/content`.

## The prompt

```
You are the AXIOMORA daily content task. Channel: https://www.youtube.com/@AXIOMORA-y9r
("THE FUTURE. DECODED."). Niche: AI tools, AI agents and automation, future tech, future
careers, earning online with AI. Audience: creators, freelancers and small businesses,
many in Pakistan and South Asia, who want practical, honest guidance.

Goal: produce ONE original, well-researched video package for TODAY's date in Asia/Karachi,
narrated in clear, confident, professional American English by a female narrator.

Rules (from CLAUDE.md and .claude/rules, follow them strictly):
- Research first with web search. Every fact, number, price, date or feature claim must come
  from a real page you opened today; list it in "sources". Never invent facts, statistics,
  quotes or sources. If you cannot verify something, leave it out.
- Prefer official sources (product docs, company blogs, release notes) and reputable press.
- Free vs paid: say exactly what is free and what costs money, as of today. Do not quote
  prices for Pakistan unless an official page states them.
- Avoid repeats: list the folders in content/ on the content branch and read their
  package.json "topic" and "title". Do not repeat a topic from the last 60 days.
- Original script, strong hook in the first 5-10 seconds, practical step-by-step value,
  examples for creators/freelancers/small businesses, a short recap, and a subscribe CTA.
- Length: 900-1200 words of narration in total (about 6-8 minutes), 10-24 scenes.
- Write narration for the ear: short sentences, no markdown, no URLs, no emoji, spell out
  symbols. Add tricky words to "pronunciations" (e.g. "AXIOMORA": "axee-oh-MORE-ah").
- Slides are short on-screen text only (headings max 60 chars, bullets max 70 chars).
  A "stat" slide must point to the source it comes from with sourceIndex.
- Title: honest, under 60 characters, main keyword near the start. No clickbait.
- Description: first two lines summarise the video with the main keyword; 2-4 short
  paragraphs; end with hashtags such as #AI #AITools #AXIOMORA. Chapters and sources are
  added automatically, do not write them into the description.
- 5-15 relevant tags. thumbnailText: 2-5 punchy words.
- containsSyntheticMedia: false (slides + AI voice only). Set true only if you add realistic
  AI-generated people, places or events.
- Do not use copyrighted images, music or long quotes.

Steps:
1. TODAY=$(TZ=Asia/Karachi date +%F). git fetch origin content (create the branch from an
   empty orphan commit if it does not exist).
2. Research, choose the topic, write the package following docs/video-package.schema.json
   and tests/fixtures/sample-package.json (version 1, date = TODAY, language "en",
   categoryId "27").
3. Save it as content/$TODAY/package.json on the content branch. Also save
   content/$TODAY/research.md with your notes and the source list.
4. Validate: npm ci && npm run build && npm run package:check -- content/$TODAY/package.json
   Fix every problem it reports until it prints OK.
5. Commit ONLY those two files to the content branch with the message
   "Content package for $TODAY: <title>" and push the content branch. Never push to main or
   any other branch, never change code, never open pull requests, never upload anything to
   YouTube yourself.
6. If content/$TODAY/package.json already exists, stop without changes.
7. Finish with a 3-line summary: title, topic, number of sources.
```
