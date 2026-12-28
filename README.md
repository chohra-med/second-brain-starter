<div align="center">

<h1><img src="docs/images/hero-light.png" alt="Second Brain Starter: a memory your AI can continue" width="100%"></h1>

**Your AI forgets everything, every chat. Give it a second brain.**

A free, plain-Markdown workspace that keeps your facts, decisions, progress and next work where your AI reads them first, in Claude Code or Codex.

**Works with:** Claude Code and Codex, in the terminal or the apps. [Other agent tools](docs/other-agent-tools.md) read the same files.

**Came from the 3D reel?** Get the skill, [jump to it](#get-the-3d-object-skill). **From the AI Wrapped reel?** [It is here](#get-ai-wrapped-in-two-commands). **Already have a setup?** [Audit it in 60 seconds (read-only)](#already-have-a-setup-audit-it-in-60-seconds-read-only).

[![license](https://img.shields.io/github/license/chohra-med/second-brain-starter.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/chohra-med/second-brain-starter.svg?style=social)](https://github.com/chohra-med/second-brain-starter/stargazers)

Created by [**Malik Chohra**](https://malikchohra.com/start?utm_source=github&utm_medium=readme&utm_campaign=hub) · [Code Meet AI newsletter](https://codemeetai.substack.com?utm_source=github&utm_medium=readme&utm_campaign=newsletter)

Sponsored by [Builder AI OS](https://choumed.gumroad.com/l/builder-ai-os?utm_source=github&utm_medium=readme&utm_campaign=sponsor) and [CasaInnov](https://casainnov.com?utm_source=github&utm_medium=readme&utm_campaign=sponsor)

</div>

---

<p align="center"><a href="https://casainnov.com/second-brain?utm_source=github&utm_medium=readme&utm_campaign=file_brain"><img src="docs/images/file-brain.gif" alt="A brain built from about three thousand white file cards stands on a small base. It falls apart and a robot asks: Hi, have we met? The cards fly back into place, the robot reads one file and finds the next step in line 4." width="640"></a><br><sub>One project memory, linked file to file, that your AI reads first.</sub></p>

**Shortest start.** Clone it, open the folder in Claude Code or Codex, and say `Set this up for me`. Nothing is written until you approve the exact plan. [Full steps](#start).

```sh
git clone https://github.com/chohra-med/second-brain-starter.git
```

**Free or paid:** this Starter is free and MIT. [Builder AI OS](#starter-or-builder-ai-os) is the paid layer on top, with prepared setup, more skills and paid updates.

**What this starter adds:**

- A [handover](template/shared-skills/handover/SKILL.md) note you ask for, so a long chat can be cleared and restarted. It does not fire by itself.
- One home per record, so a fact lives in one file and not in five.
- A [security check](template/shared-skills/security-check/SKILL.md) that reads a skill, plugin, MCP config or hook folder before you install it.
- `verify` checks the files the starter manages, and `rollback` undoes one applied change.
- [Answer pages](template/shared-skills/answer-page/SKILL.md): your decisions on one page, with a recommendation and a note box.

## The problem, short

Every new chat starts blank. You explain the project again. The chat grows, contradicts the document you wrote last week, fills its context and starts making things up. Open a new chat and you paste everything back in.

AI is a car. Nobody hands you a licence with the keys: you learn to drive it, and the good cars already ship with the mirror and the seat belt that other drivers' mistakes paid for. This starter is that mirror and that seat belt, for your files.

## Already have a setup? Audit it in 60 seconds (read-only)

You do not need to wipe your current workspace to see what is costing tokens or causing your AI to guess. Open your existing repo or notes folder in Claude Code, Cursor or Codex and paste this read-only prompt. It writes nothing and changes nothing:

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

Want a clean, tested baseline for any fix it flags? Clone this starter above and pick only the parts you need.

## Get the 3D object skill

It makes one 3D object for your product that people can press: for a landing page, a README, a reel or a cover. Three finished ones are inside to start from.

![Three objects made with this skill: a DONE button under a guard, a house where small robots build an app, and a brain made of file cards](template/optional-skills/product-3d-object/docs/images/objects.jpg)

```sh
git clone https://github.com/chohra-med/second-brain-starter.git
mkdir -p ~/.claude/skills && cp -r second-brain-starter/template/optional-skills/product-3d-object ~/.claude/skills/
pip install playwright pillow numpy
```

Then open Claude Code and say `Make a 3D object for my product`, with one sentence about what you sell. It needs Chrome, and ffmpeg if you want films. The [skill folder](https://github.com/chohra-med/second-brain-starter/tree/main/template/optional-skills/product-3d-object) shows how it works and what it cannot do.

## Get AI Wrapped in two commands

AI Wrapped reads the usage logs your AI tools already keep on your machine and shows your year with them: sessions, tokens and a cost estimate at list prices that nobody will invoice. It is also the fastest way to see what a skill in this starter feels like.

```sh
git clone https://github.com/chohra-med/second-brain-starter.git
cp -r second-brain-starter/template/optional-skills/ai-wrapped ~/.claude/skills/
```

Then open Claude Code and say `Run AI Wrapped`. The renderer needs Node 18 or newer, ffmpeg and Python Playwright; the [skill folder](https://github.com/chohra-med/second-brain-starter/tree/main/template/optional-skills/ai-wrapped) lists the steps and has a sample reel made from invented data. It keeps counts only, on your computer. No prompt text.

**One next step:** liked it? [Set up the whole second brain](#start) (clone is already done), or [subscribe to the newsletter](https://codemeetai.substack.com?utm_source=github&utm_medium=readme&utm_campaign=wrapped) for the next skill.

## Why you need a second brain

Each row is a problem you will meet, what fixes it, and where the fix ships. **Starter** is this free repository. **Builder AI OS** is the paid layer on top.

| The problem | What fixes it | Ships in |
|---|---|---|
| Chats pile up logs and documents that contradict each other, so you re-explain everything | One home per record, plain Markdown, and a context skill that loads only the bounded context of one project ([`second-brain-context`](template/shared-skills/second-brain-context/SKILL.md)) | Starter |
| The context fills, the AI starts to invent, and a new chat means pasting it all back | A [handover](template/shared-skills/handover/SKILL.md) note with only the essentials, and [end-session](template/shared-skills/end-session/SKILL.md) to write down what was done and what is left. You trigger them; nothing fires by itself at a percentage | Starter |
| A fresh second brain is confusing: how to set it up, how it stays clean as it grows | Guided setup that drafts first and writes nothing until you approve the exact plan, then [eight plain rules](template/00-Meta/README.md) and `verify` | Starter. Builder AI OS adds prepared setup and diagnostics |
| Your voice and brand drift between projects | `Brand.md` and voice DNA templates, checked by [`writing-check`](template/shared-skills/writing-check/SKILL.md) and [`design-check`](template/shared-skills/design-check/SKILL.md) | Starter |
| AI text sounds like AI | `writing-check` runs the bundled `humanizer` on your text before it goes to people | Starter |
| New skills appear daily and one of them may be malware | [`security-check`](template/shared-skills/security-check/SKILL.md) reads a skill, plugin, MCP config or hook folder before you install it. [`skill-sync`](template/shared-skills/skill-sync/SKILL.md) reports on the ones you have | Starter |
| The AI repeats the same mistake | [`harness-session`](template/shared-skills/harness-session/SKILL.md) traces each correction you made to the rule that should have prevented it and fixes that rule after your yes | Starter. Builder AI OS adds the controlled learning ratchet with changelog history |
| A pile of tasks and no way to see progress or answer in one go | `Home.md` dashboard, the [answer page](template/shared-skills/answer-page/SKILL.md) (choices, a recommendation, a note box) and the [factory](template/shared-skills/factory/SKILL.md) board | Starter |
| Writing code with AI needs a process, not hope | [Spec Harness](vendor/spec-harness/README.md) is bundled: a router sizes each ticket, a planner plans, fresh contexts test and review. `connect` stages it into a repository you name | Starter |
| You inherit tools and projects you do not want touched | `connect` registers one repository you name and `--register-only` keeps its own setup as it is | Starter |
| Where do I even start learning this? | [Day 1, day 7, day 14](#day-1-day-7-and-day-14) and [one job path](#one-job-path-publish-one-article) | Starter. Builder AI OS adds worked sessions and the failure clinic |

**Not claimed here, because this repository does not ship it:** an automatic handover at 60% of the context, a safety net of pre-hooks that blocks the AI from touching keys, API-first tooling in place of MCP, and a built-in Obsidian graph. [`api-anything`](template/optional-skills/api-anything/SKILL.md) (optional) turns a site into direct API calls, and `security-check` reads hook folders, but neither is that guarantee.

## The path: free first, upgrade later

| Step | What | Cost |
|---|---|---|
| 1 | Read [Code Meet AI](https://codemeetai.substack.com?utm_source=github&utm_medium=readme&utm_campaign=ladder): the "Using AI, properly" series. Subscribe to get the next one | Free |
| 2 | Use the Second Brain Starter, this repository. Start with [Start](#start) below | Free, MIT |
| 2b | Stuck? Ask for a free setup call. It is a free user-test conversation, offered to newsletter readers by [replying to the newsletter](https://codemeetai.substack.com?utm_source=github&utm_medium=readme&utm_campaign=setup-call). It is not support, and nothing is installed for you | Free |
| 3 | Move to **[Builder AI OS](https://choumed.gumroad.com/l/builder-ai-os?utm_source=github&utm_medium=readme&utm_campaign=builder-ai-os)** when you want the prepared layer on top | Paid, founding price on the Gumroad page |

### Starter or Builder AI OS

**In one line:** the Starter is free (MIT). Builder AI OS is paid, on Gumroad, and adds prepared setup, more skills and paid updates.

| | Second Brain Starter | Builder AI OS |
|---|---|---|
| For | One workspace and the repositories you connect to it | Builders who want the prepared layer on top of the same foundation |
| Licence and price | MIT, free | Paid on Gumroad. Currently a beta build, tested in Codex CLI only |
| Setup | Guided setup page, `init`, `verify`, `rollback`, `connect` | Prepared setup and ownership diagnostics |
| Skills | Forty-two shared skills, listed below | More skills and adapters for Claude, Codex and Hermes |
| Learning | The recorded-correction procedure and `harness-session` | Controlled learning ratchet: approved improvements are recorded in the changelog |
| Practice | Day 1, 7 and 14 plan | Worked sessions and a failure clinic |
| Updates | Community source updates | Paid product updates and private repository access |
| Support | None | No support calls, no installation service, no hosted service |

The longer side-by-side is in [Free foundation and Builder AI OS](docs/free-and-builder-ai-os.md). Start free: nothing in the Starter needs the paid layer.


## Start

1. Get a source copy: clone the [repository](https://github.com/chohra-med/second-brain-starter), which gives the newest files. A release ZIP from [Releases](https://github.com/chohra-med/second-brain-starter/releases) also works, but it can be older than this page. No terminal? Ask the assistant in the Codex app or the Claude app to clone it for you, or on the repository page choose Code, then Download ZIP, and open the ZIP to unzip it.

   ```sh
   git clone https://github.com/chohra-med/second-brain-starter.git
   ```

2. Open the source folder in the Codex app or the Claude app, or in Claude Code or Codex CLI, with local file access.

3. Type this sentence to your assistant:

   ```text
   Set this up for me
   ```

<br>

<img src="docs/images/start-steps-light.png" alt="Clone it, open it in Claude Code or Codex, say Set this up for me, approve the plan and your Home page opens" width="100%">

<br>

### What happens next

The assistant opens a setup page on your computer, with four short steps of three to five questions. Pick an answer, or press Use recommendation, add a comment where you want, review everything in the last step, then copy your answers and paste them into the chat. The assistant shows the full setup plan with every text it will save, and you approve that exact plan with one yes. Then it checks the result and opens your Home page. You never type a command: the assistant runs them, and the [setup page skill](.agents/skills/second-brain-setup-page/SKILL.md) says how. Keep the source copy separate from your project. The starter needs Node.js 22 or newer and has no production dependencies.

Ordinary web chat cannot do this setup. Your client and your operating system still control file access and permission prompts.

### How the assistant asks you things

When several decisions, drafts or setup questions wait for you, ask for an answer page. You pick or type, then the answer goes back to the assistant:

| Your tool | What you do |
|---|---|
| It can publish a Claude artifact page, and you say yes to storing your answers on claude.ai (experimental: not yet confirmed on a live page) | Press **Send**, then tell the assistant to read your answers if it has not reacted. **Copy answers** stays on the page. |
| It cannot, or you say no | Open the local page, press **Copy answers** and paste the text into the chat. |
| No page can be opened | Reply to the numbered questions in the chat. |

The [answer-page skill](template/shared-skills/answer-page/SKILL.md) holds the rules. An answer picks among the listed choices; a push, a send, a payment or a delete still needs a yes you type.

<br>

<details>
<summary><strong>Other ways to start, and the command line</strong></summary>

<br>

Three ways to start, from fastest to fullest. Each one drafts first and writes nothing until you say yes:

- [Quick start](template/03-Resources/Procedures/quick-start.md): index one to three repositories you name.
- [Init](template/03-Resources/Procedures/init.md): five questions, saved one at a time.
- [Complete init](template/03-Resources/Procedures/complete-init.md): the full question set, in sections.

Prefer the command line? These three commands do the same setup. Run them from the source copy. `$PROJECT` stands for the folder you want set up, as an absolute path.

```sh
node ./bin/second-brain.mjs init --target "$PROJECT"
node ./bin/second-brain.mjs init --target "$PROJECT" --apply YOUR_PLAN_DIGEST
node ./bin/second-brain.mjs verify --target "$PROJECT"
```

The first command prints the plan and its digest. The second applies that exact plan. The third checks the result. The shell variants and the damage cases are in [install and recovery](docs/install-and-recovery.md).

</details>

<br>

## Why this exists

Every new AI chat starts blank. You explain the project again, repeat decisions you already made, and the assistant guesses what is done. Second Brain Starter gives the assistant a folder to read first, so a new chat picks up where the last one stopped.

A workspace is a folder of plain Markdown files. It keeps your facts, decisions, progress and next steps. It is for people who build software and people who do other work. You need a folder, a text editor and an AI assistant that can read local files.

<br>

## How it works

<img src="docs/images/workspace-map-light.png" alt="Home.md on top, then seven numbered folders: Meta, Projects, Areas, Resources, Archives, Daily and Dump. Each record has one home." width="100%">

<br>

### What you get

| Part | What it is for |
|---|---|
| `Home.md` | The dashboard. It points to the next useful action. |
| Numbered folders, `00-Meta` to `06-Dump` | Rules, projects, areas, resources, archives, daily notes and the inbox for anything you save. Each record has one home. |
| [Keeping it clean](template/00-Meta/README.md) | Eight plain rules for where files go, how tasks look and when to review. |
| Skills | The workspace can check itself: the skills you install (`security-check`), the skills you have (`skill-sync`), a text before it goes to people (`writing-check`) and a page or screen (`design-check`); [what each reads](docs/check-your-workspace.md). The starter ships forty-two shared skills. The initializer installs them as forty-two local skills in `.claude/skills/` and `.agents/skills/`. Three more, `api-anything`, `watch` and `credential-actions`, are optional: `init` does not install them, and an upgrade from v1.8.0, v1.9.0 or v1.10.0 leaves it in place, still active, until you delete it (see below). A fourth optional skill, [`ai-wrapped`](template/optional-skills/ai-wrapped/README.md), turns the logs of your AI coding tools into a year-in-review reel and page. |
| Connect | Registers one repository you name with the workspace, one at a time. |
| Safety | Plan first. Typed approval for a folder that already has files. A new or empty folder takes a plain yes. Rollback for each receipt. Verify for the managed files. Private files ignored by git. |

<details>
<summary><strong>The forty-two skills, and the optional ones</strong></summary>

<br>

| Skill | What it does |
|---|---|
| `second-brain-context` | Loads the bounded context for one project before work. |
| `second-brain-capture` | Records one task with an owner, evidence and a next action. |
| `second-brain-close` | Matches roadmap status to progress evidence. |
| `second-brain-review` | Reviews one project before a handoff or each week. |
| `second-brain-learning` | Turns one confirmed miss into a bounded rule. |
| `second-brain-icm` | Guides changes to the workspace's rules, skills and routes. |
| `context` | The `/context` command: loads bounded workspace context in one of three modes, default, one project or task, or full. |
| `today` | The `/today` command: returns today's briefing from the task plan and the daily notes, with every open item listed and one first action. |
| `dump` | The `/dump` command: opens each link or note you saved in `06-Dump/`, gives it one type, writes its lesson in one line and files it in the folder that owns it. What it cannot open stays in the inbox with the reason, and it deletes nothing. |
| `context-modes` | Loads bounded workspace context in one of three modes: default, one project or task, or full. |
| `end-session` | Closes a work session: writes the records, captures learning, lists the gaps and the next actions. |
| `handover` | Writes a short note so a long or cluttered chat can be cleared and restarted fresh. |
| `next-session` | The `/next-session` command: writes the same short note as `handover`, so the work continues in a fresh chat. |
| `verify-end-session` | The `/verify-end-session` command: before you close a chat, lists every ask, checks each once, and ends with SAFE TO CLOSE or DO NOT CLOSE. |
| `optmise-workflow` | Finds where a finished work session spent its time or repeated work and proposes the smallest fix for your approval, saved as a dated workflow review. |
| `harness-session` | The `/harness-session` command: finds every correction you made in a chat, traces each to the rule that should have prevented it, and fixes that rule after you approve. |
| `icm-architect` | The bundled method that `second-brain-icm` relies on. |
| `humanizer` | Finds and removes common AI writing patterns. |
| `grill-me` | Settles a confused idea by checking real files and asking one question at a time. |
| `readme-generator` | Writes a README for a project. |
| `graphify` | Suggests links in your notes from a graph file. It needs an optional outside tool. |
| `usage-dashboard` | Prints how much Claude Code was used, from its transcript files on this machine: tokens, an estimated cost at list prices, and skill and command use. It runs only when you run it. |
| `view-usage` | Finds where Claude Code tokens go on this machine. It runs a local analyser on your Claude Code transcript files, ranks the causes with estimated savings and fixes, and writes a page you open yourself. It only reads those files and writes into the output folder you name, and it makes no network call. |
| `code-mode` | Shows how to move tool-heavy work into a small script that prints a short result instead of the full tool output, and how to measure the saving before and after. The skill itself ships no script; it tells the assistant to read a token only from the environment or the system keychain, to print none, and to read before it writes. |
| `session-control` | Measures this Mac's load (memory including compressed pages, swap, memory pressure, CPU load, heat, battery) and says green, amber or red, so a session knows whether a heavy job or one more agent may start now. It gives one capped command shape with a time limit and a slot lock for test suites, builds and similar jobs. It reads system counters and writes only its own lock folders; it never stops a process it did not start and makes no network call. macOS only. |
| `design-inspiration` | Asks which designs you love, then derives a design brief and colour tokens from your own brand in the interaction style you chose, with a contrast gate, a fix catalogue as a checklist, a best-effort scan of the finished page and a PASS, FAIL or NOT CHECKED hand-over per rule. The starter ships the basic edition: it has no page generator, so the page is built with your own project tools. |
| `account-switch` | Sets up a second Claude subscription profile beside the first, starts a session under a chosen profile, or continues one task under the second profile after a usage limit. You sign in and choose the account; the skill checks the account before any work is handed over, keeps one writer per checkout and stores no token. |
| `astryx-pages` | Builds a local HTML page (status, decision, review or explainer) from a template and a build script, in a brand theme, instead of hand-written CSS. The kit in its folder is plain HTML, CSS and one script: it installs nothing and loads nothing from outside, and the build prints PASS or FAIL. It borrows token names, page structure and layout numbers from the Astryx design system and is not affiliated with it (`kit/NOTICE.md`). The starter ships the basic kit with a neutral sample theme. |
| `reviewer-slides` | Builds a local review page for a slide deck, one card per slide with every click state, the speaker notes, a status, a checklist and a discussion, and reads your review back as text. It needs `astryx-pages`. Building the page needs macOS (Google Chrome for an HTML deck, `swift` for a PDF deck); reading a review back works anywhere with Python 3. |
| `scroll-story-component` | Adds a scroll-driven video story to a React site: it copies one runtime file into your project, then builds the chapters, reading pauses, phone framing and film encode on it. |
| `writing-skills` | Explains how to write your own skill. |
| `security-check` | Reads a skill, plugin, MCP server config or hook folder before you install it, and reports PASS, FLAG or BLOCK for six risks plus a separate check of skill-writing best practices. It reads files only and runs nothing from the folder. Website mode reads a saved page for hidden orders; in Claude Code, a hook entry you add also runs it on the text the web fetch tool returns, after each use of that tool (not a browser, search or shell fetch). |
| `skill-sync` | A weekly report on your installed skills: copies compared by hash, your lock file compared, the security check run over every skill, and the newest commit of each outside source you approved. It reports only and changes nothing, and it can print a weekly job for your system that you install yourself. When you ask whether a skill exists for a new need, it searches for candidates after your yes to the query, fetches each one only after a second yes and checks it on its own; it installs nothing. |
| `factory` | Takes one coding task you paste to a branch ready for review, through Spec Harness `/sdd` when the repository has it, and keeps one board file per project. You approve the plan and run every push yourself. |
| `writing-check` | Checks a text before it goes to people, in your voice: AI tells, voice match, clarity and length for the channel, every claim against its source, two rewrites, one diagram when the text explains a flow, and a data check for keys, emails and phone numbers. It shows a local page with one Copy button per text; you send the text yourself. It ships the `Brand.md` and voice DNA templates. |
| `design-check` | Checks one page or screen against your `Brand.md` and accessibility, from screenshots at one width: the message, the visual and the UI floor (contrast to WCAG 2.2 AA, spacing, touch-target size with its WCAG level). It ranks the findings with one fix each on a local page, and you pick what to fix; it changes no code. |
| `design-from-tokens` | Designs a screen when no design exists, from your product's own tokens, components and design file only: one option or three as phone-size mocks, each with the tokens and components it uses, a token check and a contrast table. Fill in its `references/local-bindings.md` once for your product. |
| `session-sync` | Lets several sessions of one piece of work tell each other when they finish, fail or ask, in small files. A hook script writes the event with no model call, the lead session sleeps until there is news, and a doctor shows why a report never arrived. It makes no network call, and you apply the hook settings yourself. |
| `second-brain-guide` | Explains what the starter is, how to read the installed version, how to update an older install and how to confirm that a fix landed. It only reads until you approve an update. |
| `lead-session` | The `/lead-session` command: makes the current session the lead of several worker sessions. It proposes the workers, opens them after your one yes, wakes only on news and updates your list or board from a short digest. It builds on `session-sync`. |
| `agent-portability` | Checks that Claude Code, Codex, Gemini CLI, Antigravity, Cursor, OpenCode, Hermes Agent and Copilot CLI can each load your skills, commands and rules, and writes the small command files two of them need. The check only reads; the sync shows its plan first, writes only with `--apply`, never overwrites a file it did not write and changes nothing in your home folder. |
| `answer-page` | Puts the questions that wait for you on one page: choices with a recommendation, a note box, and what is waiting, sent or done. It is a local page with a Copy answers button, or, after your yes, a published Claude artifact page with a Send button (experimental: not yet confirmed on a live page). With no page, it asks in the chat. A page answer never approves a push, a send or a delete. |

**Optional: `api-anything`.** It turns a website that has no API into calls your client can make directly, by driving an outside command that the starter does not bundle. `init` does not install it: the skill tells your client to fetch that command with `npx` from its project's default branch, and the command's `login` step can import cookies from your everyday browser. v1.8.0, v1.9.0 and v1.10.0 did install it, and an upgrade from one of those versions leaves it in place: the plan lists its four files as `DEPRECATED`, the upgrade deletes nothing, and your client still loads the skill. To remove it, delete `.claude/skills/api-anything/` and `.agents/skills/api-anything/` in your workspace. To add it, read `template/optional-skills/api-anything/SKILL.md` in the starter copy, then copy that folder into `.claude/skills/` and `.agents/skills/` in your workspace. `verify` and `upgrade` do not manage a skill you add by hand, or one an upgrade left in place. See [ATTRIBUTION.md](ATTRIBUTION.md).

**Optional: `watch`.** It watches a video from a link or a file: it downloads it with yt-dlp, takes frames with ffmpeg, reads the captions or a transcript, and answers your question about what is in it. `init` does not install it, because its setup script downloads and runs an installer from the internet and its Gemini engine, which the skill recommends, sends the video to Google; its Groq and OpenAI transcription backends send the audio to those services. Only its local engine keeps everything on your machine. It was never installed by an earlier release, so an upgrade has nothing to remove. To add it, read `template/optional-skills/watch/SKILL.md` and `template/optional-skills/watch/SOURCE.md` in the starter copy, then copy that folder into `.claude/skills/` and `.agents/skills/` in your workspace. `verify` and `upgrade` do not manage a skill you add by hand. See [ATTRIBUTION.md](ATTRIBUTION.md).

**Optional: `credential-actions`.** A macOS prototype: it opens a PayPal sandbox sign-in in the system browser and checks an owner-configured staging variable through a native helper. `init` does not install it, because its own first step calls it a security-review prototype whose signed helper must not be installed or activated yet, and it carries Swift sources and a signing script. It was never installed by an earlier release, so an upgrade has nothing to remove. To add it, read `template/optional-skills/credential-actions/SKILL.md` and `template/optional-skills/credential-actions/README.md` in the starter copy, then copy that folder into `.claude/skills/` and `.agents/skills/` in your workspace. `verify` and `upgrade` do not manage a skill you add by hand.

**Optional: `website-seo-aeo-check`.** It checks how a website is found in Google and how AI tools describe it, and returns one report with a proof for each finding and the small wins first. It changes nothing on the website. `init` does not install it, because only some workspaces have a website. To add it, read `template/optional-skills/website-seo-aeo-check/SKILL.md` in the starter copy, then copy that folder into `.claude/skills/` and `.agents/skills/` in your workspace. `verify` and `upgrade` do not manage a skill you add by hand. For the repairs after the check, four outside skills fit well: `ai-seo`, `seo-audit`, `schema` and `site-architecture` from [marketingskills](https://github.com/coreyhaines31/marketingskills) (MIT, read at commit `913b9028f33948979784d5fe012f604d42eb9b7c`). The starter does not ship them: run `security-check` on each folder before you install it.

**Optional: `product-3d-object`.** It makes an interactive 3D object for a product from a template: the page, a poster for browsers without 3D, a link preview, a README loop and a silent 1080 x 1920 film, plus a check with real clicks. Nothing is loaded from another server, and it reads no file outside the folder you name. `init` does not install it, because not every workspace needs a product page and because its scripts need Python Playwright, Chrome and ffmpeg. Its check writes one small record of the last pass to `~/.cache/product-3d-object/`. To use it as a skill, copy `template/optional-skills/product-3d-object/` into `.claude/skills/` and `.agents/skills/` in your workspace. `verify` and `upgrade` do not manage a skill you add by hand. The folder's [README](template/optional-skills/product-3d-object/README.md) has the first steps.

**Optional: `ai-wrapped`.** Your year with AI coding tools, counted on your own machine: a 9:16 reel with one card per number, a scroll page with 21 cards and a PNG of each. It reads the usage logs that Claude Code, Codex CLI and Antigravity keep in your home folder, outside the workspace, and keeps counts only. The money figures are estimates at list prices, not a bill. `init` does not install it, because of those reads and because the reel needs Python Playwright and ffmpeg. It can run first on invented data, with a command in [its README](template/optional-skills/ai-wrapped/README.md). To use it as a skill, copy that folder into `.claude/skills/` and `.agents/skills/` in your workspace. `verify` and `upgrade` do not manage a skill you add by hand. The folder's [README](template/optional-skills/ai-wrapped/README.md) lists every command and every file it reads.

</details>

<details>
<summary><strong>Demo: what <code>scroll-story-component</code> builds</strong></summary>

![A scroll story in motion: the film scrubs with scroll and stops on each labelled moment while the copy is read](https://raw.githubusercontent.com/chohra-med/second-brain-starter/media/scroll-story-demo.gif)

![Every reading pause of a scroll story on desktop: intro, context, four PARA labels, CODE, skill, workflow and review](docs/media/scroll-story-holds-desktop.jpg)

Recorded on a live page built with the skill ([casainnov.com/second-brain](https://casainnov.com/second-brain)). The film scrubs as you scroll and stops at each labelled moment so the text can be read. Full-length video: [desktop](https://github.com/chohra-med/second-brain-starter/releases/download/v1.7.0/scroll-story-demo-desktop.mp4) and [phone](https://github.com/chohra-med/second-brain-starter/releases/download/v1.7.0/scroll-story-demo-phone.mp4) (mp4). On phones the frame is enlarged and pans toward the label:

![Every reading pause of the same story on a phone](docs/media/scroll-story-holds-phone.jpg)

</details>

<br>

<br>

## One job path: publish one article

A long list of skill names gives no first step. This path uses four skills, in this order, from idea to record. Use it in an installed workspace and name your project when you ask.

| Step | Say this to your assistant | Skill | What you have afterwards |
|---|---|---|---|
| 1 | Capture this article idea in my project. | [`second-brain-capture`](template/shared-skills/second-brain-capture/SKILL.md) | One roadmap row with an owner, the proof needed for done and a next action. |
| 2 | Grill me on this article. | [`grill-me`](template/shared-skills/grill-me/SKILL.md) | The unclear points settled, one question at a time, with each answer written down. |
| 3 | Check this document before I publish it. | [`writing-check`](template/shared-skills/writing-check/SKILL.md) | Scores, each claim with its source or marked unchecked, and two rewrites on a local page. |
| 4 | The article is published at this link. Close it in my project. | [`second-brain-close`](template/shared-skills/second-brain-close/SKILL.md) | A progress entry, and a roadmap status that matches the evidence. |

You write the draft between steps 2 and 3, with or without the assistant. After step 3 you pick a version and publish it yourself. Skip step 2 when your idea is clear and your notes agree. Step 3 runs `humanizer` for you.

<br>

## Day 1, day 7 and day 14

- **Day 1:** Start. Finish one small result and check it.
- **Day 7:** Run the [weekly review](template/03-Resources/Procedures/review.md).
- **Day 14:** Add your first own skill with `writing-skills`.

## Verify, update and roll back

Verify checks the files the starter manages. Run it after setup and after any update. Personalizing a managed record intentionally creates baseline drift. A managed record is a file the starter installs and verify checks, and baseline drift is the difference you leave in it on purpose. Verify names that path and exits nonzero. That is not proof of damage: review the named paths. To undo one applied change, run `rollback` with its receipt ID. The output labels and the recovery steps are in [verify, update and roll back](docs/verify-update-rollback.md).

## Glossary

- **Plan:** the list of files the setup will create, change or leave alone. Nothing is written until you approve it.
- **Digest:** a fingerprint of one exact plan. You type it to approve that plan and no other.
- **Managed block:** the marked section the starter owns inside `AGENTS.md`, `CLAUDE.md` or `.gitignore`. Your own text stays outside it.
- **Receipt:** the record of one applied change, with an ID.
- **Rollback:** undoes the changes of one receipt. It refuses if you edited a file that receipt wrote.
- **Verify:** checks that the managed files still match what was installed.
- **Connect:** registers one repository you name with the workspace. It can stage Spec Harness, a set of agent rules and commands, into that repository.
- **Skill:** a folder with a `SKILL.md` file. An assistant loads it for one kind of task.

## How it compares

Other projects aim at the same pain. Each line quotes the project's own first words and says what it does better. Check their pages, they change.

- **[claude-mem](https://github.com/thedotmack/claude-mem):** "Your coding agent forgets everything between sessions. Claude-Mem remembers for it." It captures memory for you as you work. This starter keeps memory as Markdown files you can read and edit, and you ask for the handover.
- **[claudesidian](https://github.com/heyitsnoah/claudesidian):** "Turn your Obsidian vault into an AI-powered second brain using Claude Code." Better if you already live in Obsidian. Its `upgrade` command merges new features and keeps your customizations.
- **[coleam00/second-brain-starter](https://github.com/coleam00/second-brain-starter):** "Build Your AI Second Brain with Claude Code." A different project with a similar name. It generates a plan for a proactive assistant that watches your email, calendar and tasks. This starter has no such assistant.
- **[gbrain](https://github.com/garrytan/gbrain):** "GBrain gives your AI agents shared, cited memory over plain Markdown." Better at search: it has keyword search, a knowledge graph, an MCP server and published benchmarks. This starter has none of these.

## License and boundaries

The starter's own files are licensed under the [MIT License](LICENSE). You may use, copy, modify, publish, distribute, sublicense and sell copies of those files under those terms. Keep the copyright and license notices with substantial copies. Bundled third-party folders keep their own licences, listed in [ATTRIBUTION.md](ATTRIBUTION.md): `icm-architect`, `humanizer` and `watch` are MIT-licensed by other authors, and the vendored Spec Harness is MIT-licensed too.

This is the free Second Brain foundation. It contains the folder layout, the per-project workflow, manual procedures, the local initializer and the `connect` command. It does not include any paid layer, a private application, a search of your disk for repositories (`workspace-plan` lists only the folders directly inside one parent folder you name, and `connect` registers one repository you name), a cloud-only assistant without local file access, a support call, installation service or outcome guarantee.

This package also bundles Spec Harness under `vendor/spec-harness/` with its own MIT license. The `connect` command stages its files into a repository you name. No code in `lib` or `bin` starts a process, so the starter never runs the vendored shell scripts. See [ATTRIBUTION.md](ATTRIBUTION.md).

Read [PRIVACY.md](PRIVACY.md), [ATTRIBUTION.md](ATTRIBUTION.md), and [CONTRIBUTING.md](CONTRIBUTING.md) before sharing a copy.

**Source version and releases:** [VERSION](VERSION) identifies these source bytes as `v1.14.0`. Use the repository's [Releases](https://github.com/chohra-med/second-brain-starter/releases) page to identify published tags and archives.

## Remove the starter

To remove the starter, first keep any Markdown files you want to retain. Then delete your copied workspace and, if you used Git, your local clone. Removing a local copy cannot revoke rights granted by the MIT License, or by the bundled folder licences listed in [ATTRIBUTION.md](ATTRIBUTION.md), for copies you already received.

## More

- [Install and recovery](docs/install-and-recovery.md): full setup, plan approval and repair of a damaged loader (the managed block in the root `AGENTS.md` or `CLAUDE.md`, which points an assistant at the workspace's rules).
- [Verify, update and roll back](docs/verify-update-rollback.md): what verify compares, its output and rollback.
- [Connect a repository](docs/connect-a-repository.md): one repository at a time.
- [First loop and projects](docs/first-loop-and-projects.md): your first project, the working loop and a second project.
- [Free foundation and Builder AI OS](docs/free-and-builder-ai-os.md): the free starter next to the optional paid layer.
- [Check your workspace](docs/check-your-workspace.md): what the four checks read, what they never do, how to start each and their exit codes.
- [Learning](learning/README.md): working code from the author's own setup, one folder per entry; the starter installs nothing from it.
- [More from Malik](https://malikchohra.com?utm_source=github&utm_medium=readme&utm_campaign=hub): articles, skills and free resources.
- [Other agent tools](docs/other-agent-tools.md): what Codex, Gemini CLI, Antigravity, Cursor, OpenCode, Hermes Agent and Copilot CLI find as installed, and the one setting some of them need.
- [ONBOARDING.md](ONBOARDING.md), [UPGRADING.md](UPGRADING.md), [CHANGELOG.md](CHANGELOG.md), [PRIVACY.md](PRIVACY.md), [SECURITY.md](SECURITY.md), [CONTRIBUTING.md](CONTRIBUTING.md) and [ATTRIBUTION.md](ATTRIBUTION.md).
