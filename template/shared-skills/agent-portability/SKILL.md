---
name: agent-portability
description: "Checks that every agent tool (Claude Code, Codex, Gemini CLI, Antigravity, Cursor, OpenCode, Hermes Agent, Copilot CLI) can load this workspace's skills, commands and rules, and writes the small adapter files the tools need. Use after a skill or command is added, renamed or changed, when a tool does not find a skill or command, or when the person asks whether the workspace works in another agent tool."
metadata:
  scope: oss
---

# Agent portability

The workspace keeps one owner for each skill, command and rule. Other tools reach the owners through projections: the `.agents/skills` folder (read by most tools), a symlink or short wrapper in `.claude/skills`, generated command files for tools that need their own format, and one Gemini CLI setting that points at `AGENTS.md`. This skill checks those projections and writes the missing ones. It never edits an owner.

Four files, all Node.js 22 or newer with no dependencies:

- `check.mjs` reads the workspace and reports. It writes nothing.
- `sync.mjs` plans the projections and, with `--apply`, writes them.
- `tools.mjs` holds what each tool reads, with the documentation page behind every fact. When a tool's documentation changes, edit its row there.
- `lib.mjs` holds the shared code of the two scripts.

The workspace's own choices live in the file .agent-portability/registry.json: skills to leave out while someone else is changing them, skills that live in one folder on purpose, commands whose adapters are held, commands that get an explicit-only skill, command overrides (a generic skill other tools use instead, with a note on what needs Claude Code), named waivers, extra allowed symlink roots and text the rules file must keep.

## Do not use this when

- You want to know whether a skill is safe or up to date. Use the `security-check` or `skill-sync` skill.
- You want to install or configure a tool. This skill changes nothing in a home folder; it only prints the user settings a tool needs.

## Steps

1. **Check.** From the workspace root run `node .agents/skills/agent-portability/check.mjs --workspace .` (Claude Code can use the same path through `.claude/skills`).
   Check: exit 0 (all pass), 3 (only REVIEW items), 1 (at least one FAIL) or 2 (usage or read error). The table shows, per tool, how many skills it loads, how it reaches each command (native, adapter, skill or route only) and whether it reads `AGENTS.md`.
2. **Read each FAIL and REVIEW.** The checks are:

   | Id | What it checks |
   |---|---|
   | P1 | skill front matter: `---` on line 1, `name` equal to the folder, lowercase with hyphens, a description of 1 to 1,024 characters, no plain value holding `: ` or ` #` |
   | P2 | the `.agents` and `.claude` pair: byte-equal copies, a symlink to the other folder's owner, or a wrapper mapped in `adapters.json` in `.skill-sync/`; a wrapper's description equals its owner's (REVIEW when it differs) |
   | P3 | every symlink resolves and stays inside the workspace or an allowed root |
   | P4 | each tool's documented discovery rules, from `tools.mjs`; a rule that is not documented gives REVIEW |
   | P5 | each command has a description and a route line in `AGENTS.md` |
   | P6 | generated files exist, are current and carry their header; a file without the header is never overwritten |
   | P7 | `CLAUDE.md` imports `AGENTS.md`, every tool reaches `AGENTS.md`, its size and links, and the required text |
   | P8 | a Claude-only tool name in a skill or command comes with a fallback sentence for other tools |
   | P9 | the characters of skill names and descriptions a tool lists, against its documented budget |
   | P10 | no projection lands on a path the Second Brain installer manages |

   Check: each item has an owner fix, a registry entry with a reason, or a note for the person.
3. **Plan the projections.** Run `node .agents/skills/agent-portability/sync.mjs --workspace .`. It prints every path it would write, link or remove, and writes nothing.
   Check: exit 0 (nothing to do), 3 (changes planned or an item for the person), 1 (refused: a file this tool did not make, a file or folder where a link goes, a managed path or a symlinked parent folder; fix it first, nothing is written) or 2 (usage or read error).
4. **Apply.** Show the plan to the person, then run the same command with `--apply`. Add `--prune` only to remove generated files whose command is gone or held.
   Check: a second dry run plans nothing, and step 1 gives no new FAIL.
5. **User settings.** Some tools need one setting in the person's home folder, which this skill never writes. Print it with `--print-user-config hermes`, `codex`, `opencode` or `gemini-cli` and hand it to the person.
   Check: the person has the printed text and decides.

## What sync writes

- For each command in `.claude/commands/`: a Gemini CLI file in `.gemini/commands/<name>.toml` and an OpenCode file in `.opencode/commands/<name>.md`. Each points to the skill's `.agents/skills` entry when the command says "Invoke the `<skill>` skill", to the override's generic skill when the registry names one (and says what needs Claude Code), else to the command file, and passes the arguments.
- For a command listed under `skillShims`: an explicit-only skill in `.agents/skills/<kebab-name>/` (`disable-model-invocation: true`, plus an `openai.yaml` in its `agents/` folder for Codex), so tools that type skill names can run it.
- Never write `settings.json` in `.gemini/`: that file is the person's. Sync lists it as an item for the person until it names `AGENTS.md`, and `--print-user-config gemini-cli` prints the one key it needs.
- A relative symlink for a new skill that has its owner in one folder only: `.claude/skills/<name>` for an `.agents` owner, `.agents/skills/<name>` for a `.claude` owner.

Every generated file carries a header line naming its owner and the owner's hash: its first line, or the first line after its front matter. Only a file with that header is ever replaced or pruned. Edit the owner and run sync again; never edit the generated file.

## Example

A new command `reviewNotes` is added to `.claude/commands/`. The check gives FAIL P5 (no route line) and FAIL P6 (adapters missing). The person adds the route line to `AGENTS.md`; the dry run lists two new files; `--apply` writes them; the check then passes for that command in every tool.
