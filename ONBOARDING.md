# Guided setup contract

Use this contract only after the user asks to set up, initialize, or get started with a copied workspace. The intended first message can be as short as: `Set this up for me`.

This is a guide for a local coding client. It does not grant filesystem, shell, network, or administrator access, and it cannot suppress the client's own permission prompts. Do not describe ordinary Claude chat or Cowork as local Code execution.

## 1. Confirm the setup request

Say what will happen: select one project folder, inspect only the needed project rules and runtime, show a complete initializer plan, wait for the user's target-bound approval, apply that exact plan, verify it, and open or point to Home. Repositories are connected afterwards, one at a time, in stage 9.

Do not hijack repository maintenance, source edits, tests, release work, or an unrelated request. If intent is unclear, ask whether the user wants setup before using this route.

By default, ask the setup questions on the setup page: follow `.agents/skills/second-brain-setup-page/SKILL.md` (the same file is in `.claude/skills/`). It is for a person who does not use a terminal, in the Codex app, the Claude app or another local client. You run every command; the person picks on a local page, or asks for its recommendations, and pastes the answers back into the chat. The page changes only how the questions are asked: every stage below still applies, and only a yes the person types after the exact plan approves it. When the page cannot be shown, the skill asks the same questions in the chat.

## 2. Select one exact project root

Ask for one exact existing project folder or a new workspace at a path that does not exist yet, outside the source copy. For a new path, confirm its selected existing parent and intended folder name. Do not guess from the clone location. If the user asks for help choosing, ask them to select one parent folder and list only its immediate child directory names. Do not recursively search parents, siblings, home directories, hidden directories, symlinks, `.env` files, credentials, client data, or unrelated projects.

For choosing the project, follow only the missing-question section in the source [first-use owner](template/03-Resources/Procedures/first-use.md#2-only-ask-what-is-missing). These are read-only questions, not permission to edit records. Reuse the answers after installation; the full installed procedure starts only after verification.

Repeat the exact selected path and ask the user to confirm it before reading or writing inside it. A changed path starts selection again.

Do not create a missing target before approval. The initializer plans through real ancestors and creates the target only within its approved transaction.

## 3. Read the selected project's rules

If the confirmed target does not exist, say that it has no project rules yet; do not create it to inspect it. For an existing target, before touching the selected project, read its applicable instructions in this order when present: `AGENTS.md`, `RULES.md`, `CONTRIBUTING.md`, `ai_rules/`, `.memory/`, and `README.md`. Follow those project rules for any later project work. If they conflict with this contract, stop and explain the conflict before proceeding.

Only inspect the selected project and files required for this setup. A declared instruction path such as `.memory/` may be read when the project's rules require it. Do not browse unrelated hidden directories or open secrets, credentials, environment files, or unrelated files.

## 4. Check the required runtime

Check whether an existing Node.js runtime is version 22 or newer. The free starter has zero production dependencies. Do not install a project's dependencies just because it has a lockfile.

When Node is missing or too old, explain the need in plain language and ask for approval before installing anything. With approval, use a trusted version manager already present or the operating system's package manager. Never use curl piped to a shell, silent privilege escalation, disabled verification, arbitrary generated installers, or unrelated global packages. If no trusted route is available, link or point the user to the official Node installer and stop for them to finish that step.

## 5. Produce the canonical plan

Run the copied starter's canonical initializer only for the confirmed target: `node ./bin/second-brain.mjs init --target ABSOLUTE_TARGET`.

Translate its complete target-bound plan into plain language. Keep the full displayed plan digest unchanged. Do not write any workspace file before approval. If the plan reports a conflict, explain the named path and stop for a manual decision. Preserve existing loader instructions for manual review, or let the user separately select an empty workspace and produce a fresh plan and digest. Never rename, delete or hand-write managed markers to get past a conflict. The initializer adds its own block when a root file has no markers and this tool has no install record for it, and an installed file whose markers were removed is a conflict. A person may repair the damage the plan names, keeping their own text: put back the missing marker line exactly as shipped, or paste the whole shipped file from the starter copy when the block is gone. If the target changes or the plan changes, produce a new plan and discard the old digest.

## 6. Obtain human approval

Ask one clear question that names the exact target and asks approval for that displayed plan. The user, not the agent, approves the plan. Do not accept silence, an earlier approval, or approval for a different target or digest.

After the user approves, supply the unchanged full digest to the canonical initializer. Do not ask the user to type or copy a terminal command unless they ask for it; client permission prompts still apply.

## 7. Apply and verify

Run `node ./bin/second-brain.mjs init --target ABSOLUTE_TARGET --apply EXACT_PLAN_DIGEST`, then run `node ./bin/second-brain.mjs verify --target ABSOLUTE_TARGET`.

Report the initializer receipt ID and the verification result. A stale digest, changed target, conflict, or failed verification stops the route. Do not work around a failure with `--force`; it does not exist in V1.

After a successful verification, setup is not finished. Do not end the reply here: start stage 8 in the same reply.

## 8. Draft records and hand off

Start the setup questions in the same reply as the verification result. Say in one sentence that the files are installed and the questions come next.

If the person already answered the setup page, its answers are applied as that skill says; do not ask them again, and follow the next step they picked there. Otherwise ask only what is still `Unknown`, with the first way that works. The person may say stop at any point.

1. **A page on claude.ai**, when your tool can publish a Claude artifact page: follow the installed `.agents/skills/answer-page/SKILL.md` with the questions of `03-Resources/Procedures/init.md`. It publishes only after the person's yes that their answers are stored there. Ask question 5 (what must never be touched or shared) in the chat, not on a published page.
2. **A local page:** the setup page of this starter copy (`.agents/skills/second-brain-setup-page/SKILL.md`, from its step 2). The workspace now exists: do not plan or run `init` again, whatever that page says about the folder; list only the records its answers write, and wait for a typed yes.
3. **The chat:** the five questions of `init.md`, one at a time.

Then open or point the user to the installed `Home.md` and follow `03-Resources/Procedures/first-use.md` inside that target. That installed procedure owns missing-only questions, the exact personalization approval, the first useful artifact, its check, close and new-chat continuation. Mark unknown facts as unknown. Do not draft or overwrite records before the approval gate of the way the user chooses. Home lists three ways to start, from fastest to fullest: quick start, init and complete init. Their procedures are in `03-Resources/Procedures/`.

On repeated or interrupted setup, inspect the receipt and current installed state, verify, then fill only actual gaps through the same first-use owner. Do not replay completed writes or claim authenticated client discovery or universal client compatibility without separate observed evidence.

Connecting a repository is optional. It is stage 9, and it starts only after this stage has verified.

## 9. Connect a repository

This stage registers one repository you already work in with the workspace. Run it once per repository. It is not a scan.

1. Ask for one exact existing repository path, and nothing else. Repeat the exact path and ask the user to confirm it before reading or writing inside it. The user names each repository, and you must never list or search for repositories, siblings, parents, home directories or hidden directories to find one.
2. Read that repository's rule files before planning, in this order when present: `AGENTS.md`, `RULES.md`, `CONTRIBUTING.md`, `ai_rules/`, `.memory/`, and `README.md`. Follow those rules for any later work in that repository. If they conflict with this contract, stop and explain the conflict before proceeding. Do not open `.env` files, credentials or unrelated files.
3. Ask one question: should connect add the Spec Harness files to this repository, or only register it? If the repository has its own setup that must stay as it is, or the user is unsure, add `--register-only` to this command and to the apply command in step 6: nothing is written into the repository. Run `node ./bin/second-brain.mjs connect --target ABSOLUTE_WORKSPACE --repo ABSOLUTE_REPOSITORY` from the starter copy. It prints one complete plan for the workspace and the repository, and it writes nothing. If the default name is refused, add `--name NAME` with a plain folder name, and use the same name in every later command.
4. Translate the plan into plain language. `CREATE` lines are files and folders that do not exist yet. A `PRESERVED` line is a file the repository already has, which connect keeps unchanged. If a preserved `AGENTS.md`, `CLAUDE.md` or `RULES.md` is listed, give the user the loader block that the plan prints, to add by hand. A `Detection` other than `NONE` means the repository already has Spec Harness files or a harness receipt. Then the repository is register only: connect records it in the workspace and writes nothing into it.
5. Obtain approval for that exact plan. Name the exact workspace, repository and digest in one question. The user, not the agent, approves the plan. A changed path, name or digest needs a new plan.
6. Apply the approved plan with `node ./bin/second-brain.mjs connect --target ABSOLUTE_WORKSPACE --repo ABSOLUTE_REPOSITORY --apply EXACT_PLAN_DIGEST`, adding the same `--name` if one was used. Report the receipt ID and the status the command prints. `Status: STAGED` means the harness files were written and the repository is STAGED until `.claude/agents/.init-synthesis.json` exists. A register-only repository reports its existing status and is not changed.
7. Say plainly that nothing was committed. The optional Spec Harness `index` step is not run by connect. It needs Python 3.11 or newer. The vendored script is Bash and uses POSIX-only file APIs, so this project has not tested it on native Windows and does not guarantee it there. The connect command runs no git command. The files it created are uncommitted, and the team decides whether they go in by pull request.
8. For a STAGED repository, hand the next step to the user: open that repository in the client and run `/sdd init` inside it, under that repository's own rules. Do not run it from the starter copy. For a register-only repository, `/sdd init` is needed only if `/sdd` commands do not work there.
9. If an apply stops, do not retry blindly. Run `node ./bin/second-brain.mjs verify --target ABSOLUTE_WORKSPACE`. It lists each connection. Only a CHANGED connection and a PENDING interrupted connect print a command, and each such line names it. A NO_RECEIPT connection prints none. Use `rollback --receipt` only with the receipt ID it names.

Keep one connect per repository. Do not put several repository paths into one command.
