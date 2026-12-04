<div align="center">

<h1><img src="docs/images/hero.svg" alt="AI Wrapped: your year with AI coding tools, counted on your own machine" width="100%"></h1>

# ai-wrapped

**Your year with AI coding tools, as a reel made on your own machine.**

It reads the usage logs that Claude Code, Codex CLI and Antigravity already keep on your disk and renders a 9:16 film: it opens on a brain of dots, then shows one card per number. A scroll page with 21 cards comes with it. Nothing is uploaded, and it keeps counts only, never your prompts.

Created by [**Malik Chohra**](https://getwireai.com?utm_source=github&utm_medium=readme&utm_campaign=creator) · [Code Meet AI newsletter](https://codemeetai.substack.com?utm_source=github&utm_medium=readme&utm_campaign=newsletter)

Sponsored by [AI Mobile Launcher](https://aimobilelauncher.com?utm_source=github&utm_medium=readme&utm_campaign=sponsor) and [CasaInnov](https://casainnov.com?utm_source=github&utm_medium=readme&utm_campaign=sponsor)

</div>

---

The clip above is the sample build. Every number in it is invented.

## Start

1. Get the folder and go into it. You need Node 18 or newer. The reel also needs ffmpeg and Python Playwright (step 2).

```
git clone https://github.com/chohra-med/second-brain-starter.git
cd second-brain-starter/template/optional-skills/ai-wrapped
```

2. Install the two things the renderer uses. Skip this if you only want the scroll page.

```
pip install playwright
playwright install chromium
```

3. Render the demo reel from invented data. No logs needed.

```
node scripts/cli.mjs reel --sample
```

4. Render yours.

```
node scripts/cli.mjs reel
```

The film lands in `out/reel/ai-wrapped-reel-1080x1920.mp4`, 1080x1920, about 42 seconds. Reading a busy year of logs takes around a minute, rendering a few minutes.

![Five stills from the sample reel: the opening, the sessions card, the estimated cost card, the personality card and the tools card](docs/images/reel-beats.jpg)

## Why this exists

I wanted the December recap that music apps do, for the tools I work in all day. The data was already on my laptop: every AI coding tool writes a log with token counts per reply. Nobody reads those files, so this does.

The first version only saw five weeks, because Claude Code deletes transcripts after 30 days by default. So it now shows the range the logs cover and marks every day by what is known about it. A gap stays a gap.

## How it works

```
logs on your disk  ->  one adapter per tool  ->  stats.json  ->  reel (mp4)
~/.claude              claude.mjs                counts only     scroll page (html)
~/.codex               codex.mjs                                 PNG per card
~/.gemini/antigravity  antigravity.mjs
```

1. **Adapters.** One file per tool in `scripts/adapters/` turns that tool's log lines into the same small record: time, model, fresh input, output, cache read, cache write. Nothing else leaves the log.
2. **Stats.** `scripts/stats.mjs` adds the records up into `stats.json`: sessions, tokens, hours, weekdays, months, models, streak, longest session, estimated cost.
3. **Reel.** `scripts/reel.mjs` writes one HTML file whose picture depends only on the time you ask for. `scripts/record-reel.py` asks for each frame in turn, 30 a second, and ffmpeg joins them. The same film comes out on any machine.
4. **Page.** `scripts/build.mjs` writes the scroll page and a PNG per card from the same `stats.json`.

The reel has one rule: the frame never moves. Each card holds still for about 2.8 seconds, the things inside it keep going, and the colour behind it changes on the beat.

Counting rules worth knowing: Claude Code replies are deduplicated by message id across files, so a resumed session is counted once. Codex reports cached input inside its input total, so the adapter subtracts it. Antigravity stores each step in several files, so steps are merged by index.

A session is a conversation you started yourself, the same rule for every tool. Claude Code sessions come from the ids in your prompt history, which outlives deleted transcripts. Codex writes one file per thread, and most threads are sub-agents, automatic reviews or scripted runs: those add tokens, never sessions. Each tool is shown with the dates it covers.

The card "If you paid per token" sets the list-price estimate against your subscriptions for the same months. Plan prices live in `plans.json`, each with its source page and date. It is an estimate at list prices, not a bill.

## The cards

Opening, then sessions, tokens, top hour, top weekday, top month, biggest day, longest streak, longest session, your personality label, top model, estimated cost, if you paid per token, tools and a summary. With `--end-ask WORD` a last card asks viewers to comment that word.

## Commands

| Command | What you get |
|---|---|
| `node scripts/cli.mjs reel` | the 9:16 reel, `out/reel/ai-wrapped-reel-1080x1920.mp4` |
| `node scripts/cli.mjs page` | the scroll page `out/ai-wrapped.html` and a PNG per card |
| `node scripts/cli.mjs stats` | the numbers as JSON, printed |

Add `--sample` to any of them for invented data. Sample output goes to `out/sample/`.

## Options

| Flag | What it does |
|---|---|
| `--source claude\|codex\|antigravity\|all` | which tool's logs to read (default `all`) |
| `--year 2026` | calendar year (default: this year) |
| `--from YYYY-MM-DD --to YYYY-MM-DD` | any range |
| `--period all` | everything the logs hold |
| `--tz ZONE` | time zone for hours and days (default: your system's) |
| `--prices FILE` | another price table (default `prices.json`) |
| `--stats FILE` | reuse a saved `stats.json` in place of reading the logs again |
| `--out FILE.mp4` | reel only: where the film goes |
| `--music FILE` | reel only: a music bed under the film. Use only music you have the right to use. Without any sound flag the film is silent |
| `--sfx-dir assets/sfx` | reel only: the bundled CC0 sounds, one per section |
| `--end-ask WORD` | reel only: a last card, "Comment WORD to get it" |
| `--end-line TEXT` | reel only: the line under that word |
| `--story ID\|all` | reel only: one short video per scene (about 6 s) for stories, as `NN-<scene-id>.mp4`; ids: `opening`, `sessions-card`, `tokens-card` and so on, then `ask`. `--story-dir DIR` sets the folder |
| `--html-only` | reel only: write the reel page and stop. Open it with `?play` on the end of the address to watch it in a browser |
| `--no-png` | page only: skip the PNG export |

## What it reads

| Tool | Path |
|---|---|
| Claude Code | `~/.claude/projects`, `~/.claude/stats-cache.json`, `~/.claude/history.jsonl`; your plan tier from `~/.claude.json` and `cleanupPeriodDays` from `~/.claude/settings.json` |
| Codex CLI | `~/.codex/sessions`, `~/.codex/archived_sessions` |
| Antigravity | `~/.gemini/antigravity/brain`, `~/.gemini/antigravity-cli/brain` |

A tool that is not installed is reported as "not found", with the reason.

## Privacy

- It runs locally. The scripts make no network call. The reel page and the scroll page load two fonts from Google Fonts and nothing else.
- It keeps token counts, model names, timestamps and your plan tier. It parses log lines that also hold your text, and takes only those fields: no prompt text, reply, file path or project name is stored or shown. From the prompt history file it takes the time and session id of each prompt.
- `out/stats.json` holds every number that can appear, so you can check what would be shared before you share it.
- For anything you plan to post, render with `--sample` unless you want your real numbers out there. Sample output carries a "Sample data" tag on every frame.

## About the money

<!-- slop-ok: negation-frame | this is the fixed label printed on every money card -->
Every cost figure is an estimate at list prices, not a bill. If you pay for a subscription, you did not pay this.

Prices come from `prices.json`. Each row for OpenAI and Google models names the provider page it was read from and the date. A model with no row is shown as "price unknown" and left out of the estimate, and the reel says how many models that is. Add a row to price one. Two limits: the table uses the short-prompt rate, so very long prompts are underestimated, and prices change, so check the dates.

## Keep a full year of Claude Code logs

Claude Code removes transcripts older than `cleanupPeriodDays`, and the default is 30. To keep a year from now on, set it in `~/.claude/settings.json`:

```json
{ "cleanupPeriodDays": 400 }
```

Days that were already removed do not come back. For those, the page falls back to Claude Code's own day totals and to the times of your prompts, and labels them as such.

## Use it as a Claude skill

The folder is a skill: `SKILL.md` at the root, scripts beside it. Link it into your skills folder, then ask Claude for "my AI Wrapped reel".

```
ln -s "$(pwd)" ~/.claude/skills/ai-wrapped   # run from inside this folder
```

## The scroll page

![Four cards from the sample page: the year calendar, tokens, your hour and the estimated cost](docs/images/cards.jpg)

`node scripts/cli.mjs page` builds one page you scroll: a pinned opening and 21 cards, six of them about money. It still reads with scripting off or reduced motion on.

## More from Code Meet AI

**Open source:** [wireai-rn](https://github.com/chohra-med/wireai-rn) · [expo_boilerplate](https://github.com/chohra-med/expo_boilerplate) · [colorway-c-brand](https://github.com/chohra-med/colorway-c-brand) · [claude_design_skill](https://github.com/chohra-med/claude_design_skill)
**Products:** [AI Mobile Launcher](https://aimobilelauncher.com) · [AI Web Launcher](https://aiweblauncher.com) · [Wire AI](https://getwireai.com) · [CasaInnov](https://casainnov.com)
**Follow:** [Newsletter](https://codemeetai.substack.com) · [YouTube](https://youtube.com/@codemeetai)

## License

MIT. See [LICENSE](LICENSE).
