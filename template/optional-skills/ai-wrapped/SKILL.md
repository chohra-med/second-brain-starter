---
name: ai-wrapped
description: Renders a 9:16 year-in-review reel and a scroll page from the AI coding logs on this machine (Claude Code, Codex CLI, Antigravity), with sessions, tokens, busiest hour, models, streak and estimated cost. Use when the user says "AI Wrapped", "my year with AI", "wrapped for Claude Code", "make my AI reel", or asks how many tokens they used or what they would have cost.
---

# AI Wrapped

Reads the usage logs of AI coding tools on this machine, in place, and turns the counts into a reel (the main output) and a scroll page. Counts only.

## Run

From this skill's folder:

```
node scripts/cli.mjs reel
```

Tell the user where the film is: `out/reel/ai-wrapped-reel-1080x1920.mp4`. It needs Node 18 or newer, ffmpeg, and Python Playwright with Chromium (`pip install playwright && playwright install chromium`). If those are missing, the command says so and leaves the reel page on disk; offer to install them, or build the page instead.

| Command | Output |
|---|---|
| `node scripts/cli.mjs reel` | 1080x1920 mp4, about 42 s: the brain, then one card per metric |
| `node scripts/cli.mjs page` | `out/ai-wrapped.html` and a PNG per card |
| `node scripts/cli.mjs stats` | the numbers as JSON |

| Flag | What it does |
|---|---|
| `--sample` | invented data, so it works with no logs; writes to `out/sample/` |
| `--source claude\|codex\|antigravity\|all` | which tool's logs to read (default `all`) |
| `--year 2026` | calendar year (default: this year) |
| `--from YYYY-MM-DD --to YYYY-MM-DD` | any range |
| `--period all` | everything the logs hold |
| `--tz ZONE` | time zone for hours and days (default: the system's) |
| `--prices FILE` | another price table (default `prices.json`) |
| `--stats FILE` | reuse a saved `stats.json` |
| `--story ID\|all`, `--story-dir DIR` | reel only: one short video per scene, for stories |
| `--out FILE.mp4`, `--music FILE`, `--sfx-dir assets/sfx`, `--html-only` | reel only: output path, a music bed, the bundled CC0 sounds, or just the reel page |
| `--end-ask WORD`, `--end-line TEXT` | reel only: a last card, "Comment WORD to get it" |
| `--no-png` | page only: skip the PNG export |

## Rules

- **Privacy.** Report aggregates only. Never print or copy prompt text, file paths, project names or emails from a log. The adapters keep token counts, model names, timestamps and the plan tier, nothing else.
- **Money.** Every cost figure is "estimated at list prices, not a bill". Prices come from `prices.json`; each row carries its source and date. Never invent a price: a model with no row is "price unknown", is left out of the estimate, and is never shown as $0. If the user is on a subscription, say the estimate is not what they paid.
- **Gaps.** Show the range the logs really cover. Never extrapolate a missing month. Claude Code deletes transcripts after `cleanupPeriodDays` (30 when unset), so tell the user that raising it in `~/.claude/settings.json` keeps more history, and let them decide.
- **Sharing.** For anything the user will post, offer `--sample` first so their own numbers stay private unless they choose otherwise.
- **The reel holds still.** The frame never moves; on a beat only the things inside the picture animate. Keep that when changing `assets/reel.js`.

## What it reads

| Tool | Path | Detail |
|---|---|---|
| Claude Code | `~/.claude/projects/**.jsonl` | every reply with token counts, deduplicated by message id |
| Claude Code | `~/.claude/stats-cache.json` | day totals: messages, sessions, input and output tokens |
| Claude Code | `~/.claude/history.jsonl` | the time and session id of each typed prompt |
| Claude Code | `~/.claude.json`, `~/.claude/settings.json` | the plan tier; the `cleanupPeriodDays` setting |
| Codex CLI | `~/.codex/sessions/**.jsonl`, `~/.codex/archived_sessions/**.jsonl` | usage records, deduplicated by response id |
| Antigravity | `~/.gemini/antigravity/brain/*/.system_generated/logs/**.jsonl` (and `antigravity-cli`) | one record per step |

Each adapter in `scripts/adapters/` names the exact fields in its header comment. A new tool is one new adapter that returns the same record shape (see `scripts/adapters/common.mjs`).

## How it is built

`scripts/stats.mjs` aggregates into one JSON. `scripts/reel.mjs` turns it into a beat list and one HTML file (`assets/reel.js`, `assets/reel.css`) whose picture is a pure function of time; `scripts/record-reel.py` steps it frame by frame into an mp4. `scripts/build.mjs` and `scripts/render.mjs` write the scroll page.
