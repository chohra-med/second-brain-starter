<div align="center">

<h1><img src="docs/images/hero-pen.svg" alt="Second Brain Starter. Your AI forgets every chat, these files remember. Four parts on one line: you decide (nothing is written before your yes), files remember (one home for every record), new chats read (they start from your Home page), close saves it (what is done and what comes next). The next chat starts where this one stopped." width="100%"></h1>

**Your AI forgets everything, every chat. Give it a plain-Markdown second brain: facts, decisions and next steps in files you own, which every new chat reads first.**

<a href="https://casainnov.com/second-brain?utm_source=github&utm_medium=readme&utm_campaign=file_brain"><img src="docs/images/file-brain.gif" alt="A brain built from about three thousand white file cards stands on a small base. It falls apart and a robot asks: Hi, have we met? The cards fly back into place, the robot reads one file and finds the next step in line 4." width="640"></a>

</div>

## Start

Works with Claude Code and Codex, in the terminal or the apps; [other agent tools](docs/other-agent-tools.md) read the same Markdown files. Needs Node.js 22+ with zero production dependencies.

1. Get a source copy: clone the [repository](https://github.com/chohra-med/second-brain-starter), which gives the newest files. A release ZIP from [Releases](https://github.com/chohra-med/second-brain-starter/releases) also works, but it can be older than this page.

   ```sh
   git clone https://github.com/chohra-med/second-brain-starter.git
   ```

2. Open the source folder in Claude Code or Codex (terminal or apps) with local file access.
3. Type `Set this up for me`.

<div align="center">

[![CI](https://github.com/chohra-med/second-brain-starter/actions/workflows/test.yml/badge.svg)](https://github.com/chohra-med/second-brain-starter/actions/workflows/test.yml) [![license](https://img.shields.io/github/license/chohra-med/second-brain-starter.svg)](LICENSE) [![GitHub stars](https://img.shields.io/github/stars/chohra-med/second-brain-starter.svg?style=social)](https://github.com/chohra-med/second-brain-starter/stargazers)

Created by [**Malik Chohra**](https://malikchohra.com/start?utm_source=github&utm_medium=readme&utm_campaign=hub) · [Code Meet AI newsletter](https://codemeetai.substack.com?utm_source=github&utm_medium=readme&utm_campaign=newsletter)

Sponsored by [Builder AI OS](https://choumed.gumroad.com/l/builder-ai-os?utm_source=github&utm_medium=readme&utm_campaign=sponsor) and [CasaInnov](https://casainnov.com?utm_source=github&utm_medium=readme&utm_campaign=sponsor)

</div>

**Also in here:** [check a skill before you install it](#audit-any-third-party-skill-before-you-install-it) · [audit the setup you already have](#already-have-a-setup-audit-it-in-60-seconds-read-only) · [3D object skill](#get-the-3d-object-skill) · [AI Wrapped](#get-ai-wrapped-in-two-commands)

### What happens next

The assistant opens a local setup page, shows the full setup plan with every file it will save, and writes nothing until you approve that exact plan. Then it checks the result and opens your `Home.md`. You never type a command: the assistant runs them, and the [setup page skill](.agents/skills/second-brain-setup-page/SKILL.md) explains how. Keep the source copy separate from your project; ordinary web chat cannot run this setup.

<details>
<summary><strong>Other ways to start, and the command line</strong></summary>

Three guided flows, each drafting first and waiting for your yes: [Quick start](template/03-Resources/Procedures/quick-start.md), [Init](template/03-Resources/Procedures/init.md), and [Complete init](template/03-Resources/Procedures/complete-init.md).

Prefer the terminal or a native plugin?

- **Claude Code plugin (43 shared skills, auto-namespaced):**
  ```text
  /plugin marketplace add chohra-med/second-brain-starter
  /plugin install second-brain-starter@second-brain-starter
  ```
- **Codex CLI plugin:**
  ```sh
  npx codex-marketplace add chohra-med/second-brain-starter
  ```
- **One-command CLI init (no clone required, set `$PROJECT` to an absolute path):**
  ```sh
  npx -y github:chohra-med/second-brain-starter init --target "$PROJECT"
  ```
- **From a local clone:**
  ```sh
  node ./bin/second-brain.mjs init --target "$PROJECT"
  node ./bin/second-brain.mjs init --target "$PROJECT" --apply YOUR_PLAN_DIGEST
  node ./bin/second-brain.mjs verify --target "$PROJECT"
  ```

See [install and recovery](docs/install-and-recovery.md) for shell variants and damage recovery.

</details>

## How does a new chat know?

<div align="center">

<img src="docs/images/week-pen.svg" alt="A sample project from Monday to Friday, in six steps. Monday: you and your AI settle the launch date. It is written into Decisions.md. You say close, and it saves what is done, open and next. The chat ends: its memory is gone, your files are not. On Friday a new chat reads Home.md, Decisions.md and progress.md first, and carries on with the next step." width="640">

</div>

Three things you say, in your own words:

- **"Close this in my project."** [`second-brain-close`](template/shared-skills/second-brain-close/SKILL.md) writes what is done, checked, open and next into the project's records.
- **"Write a handover."** [`handover`](template/shared-skills/handover/SKILL.md) puts what the next chat needs into one short note. You ask for it; it does not run by itself.
- **"Continue my project."** [`second-brain-context`](template/shared-skills/second-brain-context/SKILL.md) finds the saved next step and its evidence, and the new chat goes on from there.

## Audit any third-party skill before you install it

[`security-check`](template/shared-skills/security-check/SKILL.md) is a zero-dependency Node.js 22+ static scanner (`check.mjs`) that reads any skill, plugin, MCP config or hook folder before your agent runs a single file from it. It returns `PASS` (exit `0`), `FLAG` (exit `3`) or `BLOCK` (exit `4`) with SHA-256 hashes, makes no network call and never executes anything inside the target folder.

```sh
git clone https://github.com/chohra-med/second-brain-starter.git
cp -r second-brain-starter/template/shared-skills/security-check ~/.claude/skills/
```

Run it directly on any downloaded folder:

```sh
node .claude/skills/security-check/check.mjs <folder>
```

| Check | Flags on | Blocks when |
| --- | --- | --- |
| 1. Auto-run scripts | Hooks, MCP server entries, install scripts, executables | Starts a package or download without an exact version |
| 2. Network calls | Download commands, web requests, remote shells, `git clone` | Never on its own |
| 3. Unpinned installs | Package runners without exact versions or download piped to shell | Combined with check 1 at startup |
| 4. Hidden assistant orders | Visible prompt overrides or approval-bypass switches | Invisible Unicode, hidden styling or encoded orders |
| 5. Keys in files | Personal home paths or unscanned binary/large files | Tokens, private keys or credential assignments |

Full options and website mode: [`template/shared-skills/security-check/SKILL.md`](template/shared-skills/security-check/SKILL.md).

## What do I get?

Every new chat starts blank and guesses what changed. This workspace gives your agent one plain-Markdown home (`Home.md` and numbered folders `00-Meta` to `06-Dump`) to read first.

<img src="docs/images/layers-pen.svg" alt="Three layers, each standing on the one below. Plain files: every record has one home, so nobody asks where something was decided. Handover: you ask, and it writes the note for the next chat. Checks, on top: a skill is read before it runs, with PASS, FLAG or BLOCK." width="100%">

- **Plain-Markdown memory and manual handover:** one home per record, bounded project context (`second-brain-context`), manual `handover` and `end-session` notes you trigger yourself, and `answer-page` decision boards.
- **Pre-install safety:** `security-check` audits outside skills, hooks, plugins and MCP configs before install; `skill-sync` checks installed copies and hashes weekly.
- **Deterministic workspace safety:** plan-digest approval before writing, `verify` to check managed files, `rollback` to undo one receipt, and private files kept out of git.
- **Forty-three shared skills plus six optional skills:** `init` installs forty-three shared skills as forty-three local skills in `.claude/skills/` and `.agents/skills/`; full catalog in [SKILLS.md](SKILLS.md).

**Need deterministic code verification?** For SHA-256 plan locking, a PreToolUse edit guard hook, and fresh post-build tester and verifier gates inside a code repository, use [Spec Harness](https://github.com/chohra-med/spec-harness-oss). `connect` registers your code repositories with this workspace (`--register-only` leaves an existing setup untouched).

### Where does everything go?

<img src="docs/images/map-pen.svg" alt="A new chat asks what we decided about the launch. It reads Home.md first, follows the line to 01-Projects and finds the answer in Decisions.md. The other folders: 00-Meta for rules, 02-Areas for ongoing work, 03-Resources for skills and guides, 04-Archives for finished work, 05-Daily for one note per day, 06-Dump for anything you save." width="100%">

Docs: [SKILLS.md](SKILLS.md) · [FAQ.md](FAQ.md) · [install and recovery](docs/install-and-recovery.md) · [verify, update and roll back](docs/verify-update-rollback.md) · [connect a repository](docs/connect-a-repository.md) · [check your workspace](docs/check-your-workspace.md) · [first loop](docs/first-loop-and-projects.md) · [PRIVACY.md](PRIVACY.md) · [SECURITY.md](SECURITY.md) · [learning/](learning/README.md). Personalizing a managed record intentionally creates baseline drift during `verify`; see [FAQ.md](FAQ.md).

## How does it compare?

Each line states what the other project focuses on and where this starter differs. Check their pages for current features.

| Project | Focus | Where this starter differs |
| --- | --- | --- |
| [claude-mem](https://github.com/thedotmack/claude-mem) | Automatic session capture across agents (SQLite/ChromaDB) | Plain Markdown files with zero daemon; you trigger handover yourself |
| [claudesidian](https://github.com/heyitsnoah/claudesidian) | Obsidian-first PARA starter vault with upgrade wizard | Works without Obsidian; adds plan-digest `init`, `verify`, `rollback` and `security-check` |
| [coleam00/second-brain-starter](https://github.com/coleam00/second-brain-starter) | Generates a PRD for a proactive assistant (email, calendar, tasks) | Working folder, CLI and 43 skills ready out of the box (no proactive assistant) |
| [gbrain](https://github.com/garrytan/gbrain) | Hybrid keyword/vector search, knowledge graph and MCP server | Zero-key, zero-database Markdown with built-in pre-install skill auditing |

## Need a prepared setup?

This Starter is free and MIT, and nothing in it needs a paid layer. If you want prepared setup, ownership diagnostics, extra skills and worked sessions on top of the same foundation, see [Free foundation and Builder AI OS](docs/free-and-builder-ai-os.md) or [Builder AI OS on Gumroad](https://choumed.gumroad.com/l/builder-ai-os?utm_source=github&utm_medium=readme&utm_campaign=builder-ai-os) (code `FIRST100` makes it €0 for the first 100 people; €19 after).

## Reference

<details>
<summary><strong>Already have a setup? Audit it in 60 seconds (read-only)</strong></summary>

### Already have a setup? Audit it in 60 seconds (read-only)

Open your existing repo or notes folder in Claude Code, Cursor or Codex and paste this read-only prompt. It writes nothing and changes nothing:

```text
Audit my current AI setup in this workspace. STRICTLY READ-ONLY: do not edit, create, or delete any file.

Inspect my instruction and skill files (CLAUDE.md, AGENTS.md, .claude/, .agents/, rules folders, and any skill definitions) and report a 5-point scorecard (PASS / WARN / FAIL for each):
1. Rule bloat: flag any instruction file over 200 lines or loaded on every turn with stale instructions.
2. Dead paths: list file paths or scripts named in my rules that no longer exist on disk.
3. Skill count and listing budget: count installed skills and warn if the list risks hitting Claude Code's 1% context budget for skill listings.
4. Fact duplication: spot volatile facts (prices, versions, URLs, credentials) repeated across multiple files instead of one source of truth.
5. Handover and safety gaps: check whether I have a clear manual handover procedure for long chats and a read-only check before installing outside skills.

End with the top 3 concrete fixes ranked by token or error reduction. Stop after printing the report.
```

</details>

<details>
<summary><strong>Optional skills and reel shortcuts</strong></summary>

### Get the 3D object skill

Makes one interactive 3D object for a product page, README, reel or cover (three finished examples included).

![Three objects made with this skill: a DONE button under a guard, a house where small robots build an app, and a brain made of file cards](template/optional-skills/product-3d-object/docs/images/objects.jpg)

```sh
git clone https://github.com/chohra-med/second-brain-starter.git
mkdir -p ~/.claude/skills && cp -r second-brain-starter/template/optional-skills/product-3d-object ~/.claude/skills/
pip install playwright pillow numpy
```

Open Claude Code and say `Make a 3D object for my product`. Needs Chrome, and ffmpeg for films.

### Get AI Wrapped in two commands

Reads the usage logs Claude Code, Codex CLI and Antigravity keep on your machine and renders a 9:16 recap reel plus a 21-card scroll page. Counts only, no prompt text.

```sh
git clone https://github.com/chohra-med/second-brain-starter.git
cp -r second-brain-starter/template/optional-skills/ai-wrapped ~/.claude/skills/
```

Open Claude Code and say `Run AI Wrapped`. Needs Node 18+, ffmpeg and Python Playwright. Full steps: [ai-wrapped README](template/optional-skills/ai-wrapped/README.md).

**Optional: `api-anything`.** Drives an outside command that turns a website with no API into direct calls (`npx` fetches from its default branch; `login` can import browser cookies). `init` does not install it; an upgrade from v1.8.0, v1.9.0 or v1.10.0 leaves it in place as `DEPRECATED`, so remove it with delete `.claude/skills/api-anything/` and `.agents/skills/api-anything/`. To add it, read `template/optional-skills/api-anything/SKILL.md` and copy the folder. See [ATTRIBUTION.md](ATTRIBUTION.md).

**Optional: `watch`.** Downloads and reads video with yt-dlp, ffmpeg and optional cloud backends (Gemini, Groq, OpenAI). `init` does not install it. Read `template/optional-skills/watch/SKILL.md` and `template/optional-skills/watch/SOURCE.md` before copying.

**Optional: `credential-actions`.** A macOS PayPal sandbox security-review prototype whose signed helper must not be installed yet. `init` does not install it. Read `template/optional-skills/credential-actions/SKILL.md` and `template/optional-skills/credential-actions/README.md`.

**Optional: `website-seo-aeo-check`.** Read-only Google SEO and AI-answer visibility audit. `init` does not install it. Read `template/optional-skills/website-seo-aeo-check/SKILL.md`. For repairs, four outside MIT skills fit well (`ai-seo`, `seo-audit`, `schema`, `site-architecture` from [marketingskills](https://github.com/coreyhaines31/marketingskills), read at commit `913b9028f33948979784d5fe012f604d42eb9b7c`): run `security-check` on each before installing.

**Optional: `product-3d-object`.** Interactive 3D product object builder (see [Get the 3D object skill](#get-the-3d-object-skill)). `init` does not install it; requires Playwright, Chrome and ffmpeg.

<!-- slop-ok: negation-frame | test/ai-wrapped-skill.test.mjs requires this exact phrase -->
**Optional: `ai-wrapped`.** Local AI usage recap (counts only; money figures are estimates at list prices, not a bill). `init` does not install it; read `template/optional-skills/ai-wrapped/README.md` before copying.

</details>

<details>
<summary><strong>Demo: what <code>scroll-story-component</code> builds</strong></summary>

![A scroll story in motion: the film scrubs with scroll and stops on each labelled moment while the copy is read](https://raw.githubusercontent.com/chohra-med/second-brain-starter/media/scroll-story-demo.gif)

![Every reading pause of a scroll story on desktop: intro, context, four PARA labels, CODE, skill, workflow and review](docs/media/scroll-story-holds-desktop.jpg)

Recorded on a live page built with the skill ([casainnov.com/second-brain](https://casainnov.com/second-brain)). Full-length video: [desktop](https://github.com/chohra-med/second-brain-starter/releases/download/v1.7.0/scroll-story-demo-desktop.mp4) and [phone](https://github.com/chohra-med/second-brain-starter/releases/download/v1.7.0/scroll-story-demo-phone.mp4) (mp4). On phones:

![Every reading pause of the same story on a phone](docs/media/scroll-story-holds-phone.jpg)

</details>

## More from Code Meet AI

**Open source:** [spec-harness-oss](https://github.com/chohra-med/spec-harness-oss) · [wireai-rn](https://github.com/chohra-med/wireai-rn) · [expo_boilerplate](https://github.com/chohra-med/expo_boilerplate) · [colorway-c-brand](https://github.com/chohra-med/colorway-c-brand) · [claude_design_skill](https://github.com/chohra-med/claude_design_skill)
**Products:** [Builder AI OS](https://choumed.gumroad.com/l/builder-ai-os?utm_source=github&utm_medium=readme&utm_campaign=more) · [AI Mobile Launcher](https://aimobilelauncher.com) · [AI Web Launcher](https://aiweblauncher.com) · [Wire AI](https://getwireai.com) · [CasaInnov](https://casainnov.com)
**Follow:** [Newsletter](https://codemeetai.substack.com) · [YouTube](https://youtube.com/@codemeetai)

MIT licensed ([LICENSE](LICENSE); third-party notices in [ATTRIBUTION.md](ATTRIBUTION.md)). [VERSION](VERSION) identifies these source bytes as `v1.14.0`. See [Releases](https://github.com/chohra-med/second-brain-starter/releases) for published tags and archives.
