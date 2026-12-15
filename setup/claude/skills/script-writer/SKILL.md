---
name: script-writer
description: Write original, engaging AXIOMORA YouTube scripts with strong hooks, storytelling, scene breakdowns and CTAs, using only researched facts. Use after an idea has been chosen.
---

# Script writer

Turn a researched idea into an original, educational script that is ready for production.

## Before you start (every time)
1. Call the MCP tool **`server_status`** (available now). Read `integrations`.
2. Only use an integration whose state is `enabled`. If it is `disabled` or `incomplete`, say so plainly, name the missing variables, point to `docs/ENVIRONMENT.md`, and continue with what does work.
3. Never say an external service is connected unless `server_status` shows it `enabled` **and** a real call in this session succeeded.

## Tools
| Tool | Status | Use for |
|---|---|---|
| `server_status` (MCP) | Available | Check integrations |
| `script_save` / `script_get` (MCP) | **Planned, not available yet** | Save versions to `data/scripts/` |
| `script_check_facts` (MCP) | **Planned, not available yet** | Match each claim to a source |
| Claude Code `WebFetch` | Available | Re-open a source to check a fact |

Until `script_save` exists, return the script in chat and offer to save it as a file in `data/scripts/`.
Script logic (length estimate, structure checks) belongs in `src/services/`; do not duplicate it here once built.

## Inputs required
- Chosen idea (title, angle, target keyword) and its **research sources** from `youtube-research`.
- Format and target length. Default long-form 8–10 min (~150 spoken words per minute); Short ≤ 60 s.
If sources are missing, stop and ask for research first.

## Workflow
1. **Promise**: one sentence on what the viewer will know or be able to do.
2. **Hooks**: write 3 options for the first 5–10 s (surprising sourced fact, question, bold but true promise). Recommend one.
3. **Outline**: intro → 3–5 sections → recap → CTA. Each section has one main point.
4. **Draft**: conversational, short sentences, one idea per sentence. Use a story, example or analogy in each section. Add open loops ("in a minute I'll show…") to keep retention.
5. **Scene breakdown**: for each scene give time range, narration, on-screen visual, on-screen text, B-roll note.
6. **CTA**: one main action (subscribe / watch next video / comment question). Natural, not pushy.
7. **Fact check**: every claim has a source tag `[S1]`. Remove anything unsourced.
8. **Review**: hand to the `quality-reviewer` agent, then to `seo-specialist` for title/description.

## Rules
- Original writing only; never copy competitor scripts. Quotes must be short and attributed.
- Educational and accurate first, entertaining second. No clickbait the video does not deliver.

## Expected output
```markdown
## Script: <working title>
Promise: ... | Length: ~<n> words (~<m> min) | Keyword: ...
### Hook options
1. ... 2. ... 3. ...  (Recommended: #)
### Scenes
| # | Time | Narration | Visual | On-screen text | B-roll |
### CTA
...
### Sources
[S1] <title> — <publisher>, <date> — <URL>
```

## Example (one scene)
| 2 | 0:10–0:45 | "Last month, <company> released <thing> [S1]. Here's why that matters for you…" | Screen recording of the announcement page | "What changed?" | Typing on laptop |
