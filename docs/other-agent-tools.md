# Use the workspace from other agent tools

The starter installs every skill twice: in `.claude/skills` for Claude Code and in `.agents/skills`, the shared folder that most other agent tools read. The rules sit in the root `AGENTS.md`; `CLAUDE.md` imports it. So most tools find the skills and the rules with no extra step. This page says, tool by tool, what works as installed and the one setting some tools need. The installer writes none of these settings.

| Tool | Skills | Rules (`AGENTS.md`) | How you start a skill | Setting you may add |
|---|---|---|---|---|
| Claude Code | `.claude/skills` | through the `CLAUDE.md` import | `/name` | none |
| Codex | `.agents/skills` | read directly | `$name`, or `/skills` | a larger skill-list budget, if skills go missing from its list (below) |
| Gemini CLI | `.agents/skills` | only when its settings name it | the model picks the skill; `/skills list` shows them | one project setting (below) |
| Antigravity | `.agents/skills` | read directly | `/name` | none |
| Cursor | `.agents/skills` (also reads `.claude/skills`) | read directly | `/name` | none |
| OpenCode | `.agents/skills` (also reads `.claude/skills`) | read directly | `@name`, or the model calls its skill tool | optional: skip the second folder (below) |
| Hermes Agent | `.agents/skills` inside a git repository, after `hermes skills trust` | read directly | `/name` | outside a git repository, one user setting (below) |
| GitHub Copilot CLI | `.agents/skills` (also reads `.claude/skills`) | read directly | `/name` | none |

A skill that names a tool only one host has (for example a question tool) says what to do where that tool is missing. `test/agent-portability.test.mjs` checks that, the front matter every tool must parse, and that each skill reaches both folders.

For skills and commands you add yourself, the `agent-portability` skill runs the same checks on your workspace (`node .agents/skills/agent-portability/check.mjs --workspace .`) and plans the small files other tools need; `test/agent-portability-skill.test.mjs` covers its two scripts. A fresh install reports no FAIL and a few REVIEW lines: the settings below, and the bundled `humanizer` skill, which ships as its author wrote it.

## The settings

Read each one before you add it. They live in your own files, so the starter never changes them.

- **Gemini CLI.** It reads `GEMINI.md` unless told otherwise. In the workspace, create `.gemini/settings.json`, or add the `context` key to the one you have:

  ```json
  { "context": { "fileName": ["AGENTS.md"] } }
  ```

- **Hermes Agent.** Project skills load only inside a git repository, after `hermes skills trust`. For a workspace that is not a repository, add its skill folder to `~/.hermes/config.yaml`, with your own path:

  ```yaml
  skills:
    external_dirs:
      - "/path/to/your/workspace/.agents/skills"
  ```

- **Codex.** It lists skills within a budget: 2% of the context window, or 8,000 characters when the window is unknown. The starter's forty-three skills alone list more than 8,000 characters of names and descriptions, so on Codex add this budget setting in `~/.codex/config.toml` (review it first; the installer writes none of it):

  ```toml
  [skills]
  max_context_tokens = 10000
  ```

  So in Codex the starter's skills already go past the default: raise the budget right after install, before you rely on it finding every skill. The `agent-portability` check reports the current total as a P9 REVIEW line; it is gone once the budget is large enough.

  Codex saves an approval as the exact command, so the same kind of command asks again with other arguments. For a routine you approve often, put it behind one small script and approve that script with a rule file in `~/.codex/rules/` that lists its allowed subcommands; keep a `not_match` line for what must still ask. A rule matches every command that starts with the listed words, so list only subcommands that are safe with any arguments. Do this only for helpers whose listed subcommands only read and never change anything outside the machine. `agent-portability` prints one neutral example and writes nothing there: `node .agents/skills/agent-portability/sync.mjs --workspace . --print-user-config codex`.

  A browser connection belongs to one session: a terminal session can lack the connection that the desktop app has, and a browser tool can refuse a file upload. Check the connection from the session that will use it, with a read-only step, before you plan browser work there. When an upload is refused, name the file for the person to attach; do not try another route.

- **OpenCode.** It reads both skill folders, and the `.agents` copy wins by name. To skip the second scan, start it with `OPENCODE_DISABLE_CLAUDE_CODE_SKILLS=1`.

- **Hooks.** A hook you register for one tool (a reminder on each prompt, a block before a push) does not run in another tool. A rule that only a hook enforces is kept in the other tool only if its text is in `AGENTS.md` or in the brief the session gets. When you move work to another tool, check which of your gates are hooks.

## Where these facts come from

Each tool's own documentation: [Claude Code skills](https://code.claude.com/docs/en/skills), [Codex skills](https://learn.chatgpt.com/docs/build-skills) and [AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md), [Gemini CLI skills](https://geminicli.com/docs/cli/skills/) and [configuration](https://geminicli.com/docs/reference/configuration/), [Antigravity customization](https://antigravity.google/docs/customization-discovery/) and [rules](https://antigravity.google/docs/rules), [Cursor skills](https://cursor.com/docs/skills) and [rules](https://cursor.com/docs/rules), [OpenCode skills](https://opencode.ai/docs/skills) and [rules](https://opencode.ai/docs/rules/), [Hermes Agent skills](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills) and [context files](https://hermes-agent.nousresearch.com/docs/user-guide/features/context-files), [Copilot CLI skills](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills) and [instructions](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions). Tools change; when one stops finding a skill, check its page first.
