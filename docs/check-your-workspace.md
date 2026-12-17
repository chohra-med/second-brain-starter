# Check your workspace

Since v1.12.0 the workspace can check itself in four ways: the skills you install (`security-check`), the skills you already have (`skill-sync`), a text before it goes to people (`writing-check`), and a page or screen (`design-check`). Every line below is taken from the skill's own `SKILL.md`, named in each section; where the starter changelog is the source, it is `CHANGELOG.md`, v1.12.0.

| Check | What it reads | How you start it | Exit codes |
|---|---|---|---|
| [`security-check`](#security-check) | One skill, plugin, MCP server config or hook folder | `node .claude/skills/security-check/check.mjs <folder> --project <project>` | 0 PASS, 3 FLAG, 4 BLOCK, 2 usage or read error |
| [`skill-sync`](#skill-sync) | Every skill in `.claude/skills` and `.agents/skills` | `node .claude/skills/skill-sync/sync.mjs --workspace .` | 0 nothing for you, 3 something needs you, 4 a BLOCK, 2 usage or read error |
| [`writing-check`](#writing-check) | One text, plus your `Brand.md` and `00-Meta/Voice-DNA.md` | Ask the assistant to check, tighten or review a text | none: it ships no script |
| [`design-check`](#design-check) | One page or screen, from screenshots at one width | Ask the assistant to review a page or screen | `contrast.mjs`: 0 printed a result, 2 usage error |

None of them sends, installs or changes anything for you. You approve each next step.

## security-check

Source: `template/shared-skills/security-check/SKILL.md`.

- **Reads:** "a skill, plugin, MCP server config or hook folder before it is installed or updated", for six risks, plus a separate best-practice verdict for skills. In website mode (`--web`) it reads "the text of a web page an assistant fetched" for hidden orders only. In Claude Code, `--print-hook` prints a hook entry that runs this check on the text the web fetch tool returns, after each use of that tool; you add it yourself. It does not see what a browser tool, a search or a shell command fetches.
- **Never does:** "The script reads files only, and with `--web-hook` its standard input. It never starts a file from the folder, installs nothing and makes no network call." It also does not review your own code changes and does not watch a running server.
- **Start it:** name the folder, then run the line in the table from the workspace root. The `.agents/skills` copy is the same file.
- **Exit codes:** 0 (PASS), 3 (FLAG), 4 (BLOCK) or 2 (usage or read error). "A BLOCK is final": you may lower a FLAG to PASS only with a one-line reason, never a BLOCK.
- **Reports:** key values are masked. The report shows the first four characters and the length, never the value.

## skill-sync

Source: `template/shared-skills/skill-sync/SKILL.md`.

- **Reads:** every skill in the workspace. It compares the two skill folders by hash, compares each skill with your lock file, runs the security check over them, and reads the newest commit of each outside source you approved.
- **Never does:** "the script never downloads, installs or updates a skill, and it never writes your lock file or your sources list." Its only outside call is `git ls-remote` for each approved source, and `--offline` skips it.
- **Start it:** the line in the table, once, or on a weekly schedule. `--print-schedule` prints a Monday 09:00 job for macOS, Linux or Windows; you install it yourself.
- **Exit codes:** 0 (nothing for you), 3 (something needs you), 4 (the security check found a BLOCK) or 2 (usage or read error).
- **Output:** one report page, `skill-sync-<date>.html`, with sections Need your review, Left for you, Waiting and Done.

## writing-check

Source: `template/shared-skills/writing-check/SKILL.md`.

- **Reads:** one text that goes to people, or the facts for it, with the channel and the audience. It loads your brand file (the project's `Brand.md`, else `00-Meta/Brand.md`) and `00-Meta/Voice-DNA.md`.
- **Does:** scores AI tells, voice match, clarity and length for the channel, checks each claim against its source, offers two rewrites, adds one diagram when the text explains a flow, flags keys, emails and phone numbers, and shows a local page with one Copy button per text.
- **Never does:** "The person sends the text; this skill never sends." The skill ships no script and contacts no address.
- **Start it:** ask the assistant to check, tighten or review a text, and name the channel.
- **Exit codes:** none. It has no script.

## design-check

Source: `template/shared-skills/design-check/SKILL.md`.

- **Reads:** one page or screen, from screenshots at one width, against your `Brand.md` and the UI floor: contrast to WCAG 2.2 AA, spacing, and touch-target size with its level named.
- **Never does:** "it changes no code" and "installs nothing and signs in nowhere". When a page needs a login, you sign in or send the screenshots; the assistant never types a password.
- **Start it:** ask the assistant to review the design, look, brand fit or accessibility of a page or screen. It first asks for the page, its job, the width, whether to check dark mode, and how the login is handled.
- **Exit codes:** `contrast.mjs`, the one script, "reads its arguments only". Exit 0 means it printed a result, 2 a usage error.
- **Limit:** this is the floor, not a full accessibility audit.

## Where to go next

- [Verify, update and roll back](verify-update-rollback.md) checks the starter's own files, which these four checks do not.
- [Other agent tools](other-agent-tools.md) says where Codex, Gemini CLI and others find these skills.
- A separate folder, [`learning/`](../learning/README.md), holds working code from the author's own setup. The starter does not install anything from it.
