# Workflows

Status: **planned, not implemented.** These map Claude skills/agents to future MCP tools.

| Step | Skill | Agent | MCP tools (only `server_status` exists today) | Approval |
|---|---|---|---|---|
| 1. Research | `youtube-research` | researcher | `youtube_search_videos`, `youtube_get_video_stats`, `ideas_list_past`, `ideas_save` | No |
| 2. Script | `script-writer` | scriptwriter | `script_save`, `script_get`, `script_check_facts` | Review |
| 3. Review | – | quality-reviewer | `script_check_facts` | Review |
| 4. SEO | `youtube-publishing` (step 2) | seo-specialist | – | Review |
| 5. Video production | `video-production` | – | `production_plan_scenes`, `voice_generate`, `visual_generate`, `subtitles_create`, `video_render`, `video_export` | Yes, before paid generation |
| 6. Publish | `youtube-publishing` | – | `youtube_auth_status`, `youtube_upload_video`, `youtube_set_thumbnail`, `youtube_update_metadata`, `youtube_add_to_playlist` | **Yes, always** |
| 7. Analytics | `analytics` | – | `analytics_channel_report`, `analytics_video_report`, `analytics_traffic_sources`, `youtube_list_channel_videos` | No |

Every skill first calls `server_status` and only uses integrations shown as `enabled`.

## Flow
```
idea → research (sources) → script → quality review → SEO metadata
     → assets in storage/ → [Aqsa approves] → upload as private → [Aqsa approves] → publish
     → analytics after 48 h / 7 days → learnings saved to data/
```

## Rules
- No step invents facts; research sources travel with the script.
- Past ideas are checked to avoid repeats.
- Every write to YouTube stops and waits for approval.
