---
name: youtube-publishing
description: Prepare AXIOMORA YouTube metadata, thumbnails, playlists, upload and scheduling. Never uploads, publishes or schedules without Aqsa's explicit approval. Use when a finished video is ready to go to YouTube.
---

# YouTube publishing

Prepare everything for upload, show it to Aqsa, and only after her explicit approval upload as **private** and then publish or schedule.

## Before you start (every time)
1. Call the MCP tool **`server_status`** (available now). Read `integrations`.
2. Only use an integration whose state is `enabled`. If it is `disabled` or `incomplete`, say so plainly, name the missing variables, point to `docs/ENVIRONMENT.md`, and continue with what does work.
3. Never say an external service is connected unless `server_status` shows it `enabled` **and** a real call in this session succeeded.

Relevant integration: `youtube`. It must be `enabled` **and** the authenticated channel must match `YOUTUBE_CHANNEL_ID` before any write.

## Tools
| Tool | Status | Use for |
|---|---|---|
| `server_status` (MCP) | Available | Check youtube integration |
| `youtube_auth_status` (MCP) | **Planned, not available yet** | Signed-in channel ID vs YOUTUBE_CHANNEL_ID |
| `youtube_upload_video` (MCP) | **Planned, not available yet** | `videos.insert` as private; needs `confirm: true` |
| `youtube_set_thumbnail` (MCP) | **Planned, not available yet** | `thumbnails.set`; needs `confirm: true` |
| `youtube_update_metadata` (MCP) | **Planned, not available yet** | `videos.update` (title, description, tags, schedule); needs `confirm: true` |
| `youtube_add_to_playlist` (MCP) | **Planned, not available yet** | `playlistItems.insert`; needs `confirm: true` |

Until these exist, prepare the package and give Aqsa step-by-step instructions to upload in YouTube Studio herself.
Upload/auth logic lives in `src/auth/`, `src/providers/` and `src/services/`; this skill only orchestrates.

## Workflow
1. **Collect**: final video file, script, sources, asset/licence log, thumbnail options.
2. **Metadata** (with `seo-specialist` agent):
   - Title: 3 options, ≤ ~60 characters, keyword near start, honest.
   - Description: first 2 lines = hook + keyword; then summary, chapters (00:00 …), sources, credits/licences, links.
   - Tags: 5–15 relevant. Category. Language. "Altered or synthetic content" flag if needed. Made for kids: no (confirm).
3. **Thumbnail**: 2–3 concepts (≤ 4 words of big text, one focal point, high contrast, 1280×720, < 2 MB).
4. **Playlist**: suggest the best existing playlist or a new one.
5. **Schedule**: suggest a date/time; default visibility **private** until approved.
6. **Approval gate**: show the full package and ask: "Do you approve uploading this video as PRIVATE to channel <ID>?" Wait for a clear yes from Aqsa. A yes for upload is **not** a yes for publishing.
7. **Upload** (only after yes): verify channel identity, upload private, set thumbnail, add to playlist. Report the real video ID/URL from the API response.
8. **Publish/schedule gate**: ask again before making it public or scheduling.
9. **Log**: save video ID, time, metadata version to `data/`.

## Rules
- Never upload, publish, schedule, change metadata or delete without explicit approval in this conversation.
- Never report success without the API's returned video ID.
- Deleting videos is out of scope for this skill.

## Expected output
```markdown
## Publishing package: <title>
Channel check: <verified / not available yet>
### Title options  1. ... 2. ... 3. ...
### Description
...
### Tags | Category | Language | Synthetic content flag
### Thumbnail concepts
### Playlist | Proposed schedule (Asia/Karachi time)
### Approval needed
"Reply YES to upload as PRIVATE." (nothing has been uploaded)
```
