---
name: video-production
description: Plan and manage AXIOMORA video production from an approved script, including voiceover, visual prompts, subtitles, rendering and export. Use when turning a script into a finished video file.
---

# Video production

Turn an approved script into production assets and a final video, with costs shown before anything paid runs.

## Before you start (every time)
1. Call the MCP tool **`server_status`** (available now). Read `integrations`.
2. Only use an integration whose state is `enabled`. If it is `disabled` or `incomplete`, say so plainly, name the missing variables, point to `docs/ENVIRONMENT.md`, and continue with what does work.
3. Never say an external service is connected unless `server_status` shows it `enabled` **and** a real call in this session succeeded.

Relevant integrations: `voice` (VOICE_PROVIDER_API_KEY), `video` (VIDEO_PROVIDER_API_KEY). **No voice or video provider has been chosen or tested yet.** Until then this skill produces plans, prompts and subtitle files only.

## Tools
| Tool | Status | Use for |
|---|---|---|
| `server_status` (MCP) | Available | Check voice/video integrations |
| `production_plan_scenes` (MCP) | **Planned, not available yet** | Scene list with timings from a script |
| `voice_generate` (MCP) | **Planned, not available yet** | Voiceover audio → `storage/audio/` |
| `visual_generate` (MCP) | **Planned, not available yet** | Images/clips from prompts → `storage/videos/` |
| `subtitles_create` (MCP) | **Planned, not available yet** | SRT from script + timings |
| `video_render` / `video_export` (MCP) | **Planned, not available yet** | Assemble and export MP4 |

Provider calls go in `src/providers/`, production steps in `src/services/` and `src/workflows/`. Never call provider APIs directly from the skill.

## Workflow
1. **Input check**: approved script with scene table. If not approved, stop.
2. **Production plan**: per scene: duration, narration, visual type (screen recording, generated image, stock, text card), asset source, licence.
3. **Voiceover**: clean narration text (no stage directions), pronunciation notes, pace (~150 wpm), voice style. If `voice` is enabled: show estimated cost, wait for Aqsa's OK, then generate.
4. **Visual prompts**: for each generated visual write a prompt with subject, style, framing, aspect ratio (16:9 long-form, 9:16 Shorts), and "no text in image" unless needed. Keep one consistent style per video.
5. **Subtitles**: SRT with ≤ 42 characters per line, ≤ 2 lines, synced to narration timings.
6. **Assembly**: order, transitions, music (licensed only), on-screen text. If `video` is enabled: show cost, wait for OK, render.
7. **Export**: MP4, H.264, 1080p (long-form 1920×1080, Shorts 1080×1920), AAC audio. Save to `storage/videos/<slug>/`.
8. **Asset log**: every asset with source and licence, for the publishing step.

## Rules
- Show the cost and get approval before any paid generation.
- Only licensed music, footage and images. Record each licence.
- Mark realistic AI-generated people/events as synthetic when YouTube requires it.

## Expected output
```markdown
## Production plan: <title>
| Scene | Time | Visual type | Prompt / source | Licence | Status |
### Voiceover text (clean)
...
### Subtitles
storage/videos/<slug>/<slug>.srt (or SRT text if saving is not available)
### Cost estimate (needs approval)
| Item | Provider | Estimate |
### Asset log
| File | Source | Licence |
```
