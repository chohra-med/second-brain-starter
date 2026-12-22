# Learning and scaling

Learning is a recorded correction, not a claim that an AI silently improved itself.

1. Capture one confirmed miss and its cause, or one standing rule the person gives.
2. Put the rule where it belongs: facts for changing values, decisions for choices, procedures for repeatable work, and `00-Meta/Working-Agreement.md` for a rule that holds in every project. Never keep a rule only in one assistant's private memory; that memory may hold at most a one-line pointer to the owner, so every agent tool reads the same rule.
3. In a fresh session, ask for the rule before work begins.
4. Mark it verified only when that session follows it.

## Capture at the miss, then one lesson list

The four steps above run when someone remembers to run them. These parts make the capture happen at the moment of a correction, and make later sessions read what was learned. They are optional. Set them up once, in two steps: copy three files from the `second-brain-learning` skill folder (`assets/`), then add the three lines below to `00-Meta/Working-Agreement.md`, the file every task reads. Without those lines no session reads the lesson list, and no closeout shows a pending lesson.

```markdown
- At the start of every task, read `00-Meta/Lessons.md` and open the owner of each lesson whose "When" matches the task.
- When I correct the work, write one pending lesson in `00-Meta/Learning/pending/` in the shape its README shows, then carry on. Change no rule at that moment. Only my approval makes it a rule.
- At every closeout and handover, list the files in `00-Meta/Learning/pending/` and ask me to approve, comment or reject each one. After following a lesson, append one line to `00-Meta/Learning/uses.md`.
```

What each part does:

- **Pending lessons.** When the person corrects the work, write one pending lesson file in `00-Meta/Learning/pending/`, in the shape `00-Meta/Learning/README.md` shows (copied from `assets/Learning-README.md`), then carry on with the task. A pending lesson is a proposal. Change no rule at that moment.
- **The person decides.** At every closeout and handover, list the files in `00-Meta/Learning/pending/` and ask the person to approve, comment or reject each one. Only an approval makes a lesson a rule, written once in its owner (step 2). An approved file moves to `approved/`, a rejected one to `rejected/` with the reason. Never delete one.
- **The lesson list.** `00-Meta/Lessons.md` (copied from `assets/Lessons.md`) holds one row per approved lesson: when it applies, the rule in a few words, its owner, its status and the date. Read it at the start of every task and open the owner of each row whose "When" matches. Keep it under 40 rows and 6,000 bytes; over that, propose merges and never drop a row silently.
- **The use log.** After following a lesson, append one line to `00-Meta/Learning/uses.md` (copied from `assets/uses.md`). A line is evidence; on its own it never makes a lesson verified (step 4 does).
- **The correction reminder (Claude Code only, optional).** `correction-reminder.py` in the skill folder is a prompt hook. When a message reads as a correction it adds one line that asks the session to write the pending lesson. It writes nothing itself and exits 0 on any error. To turn it on, add it as a `UserPromptSubmit` command hook in the project's `.claude/settings.json`: `python3 -I "$CLAUDE_PROJECT_DIR/.claude/skills/second-brain-learning/correction-reminder.py"`. Other tools have no such hook: there the session decides when a message is a correction.
- **The memory index check.** An assistant's private memory may hold one-line pointers only (step 2). `python3 -I .claude/skills/second-brain-learning/memory-index-check.py <index file>` reports its size against a limit (default 3,200 bytes), broken links and unlinked files; `--compare <older index>` proves a shortened index lost no link. Over the limit, propose merges to the person. Never delete a memory file to pass.

`00-Meta/Learning/` quotes the person's own words about their own work. Keep it private: it stays out of anything shared or published.

As the vault grows, keep one owner per fact, archive finished projects, and load procedures only when the task needs them. Add automation after the manual path works and you can explain its failure mode.

## Inputs

- Working (this run): one confirmed miss and its cause, or one standing rule the person gives.
- Reference (every run): the owner the rule belongs in, which is the selected project's [facts](../../01-Projects/Selected-Project/FACTS.md), its [decisions](../../01-Projects/Selected-Project/Decisions.md), one procedure in this folder, or the [working agreement](../../00-Meta/Working-Agreement.md) for a rule that holds in every project.

## Outputs

- The rule, written once in its owner.
- Its verified mark, added only after step 4.
- When the optional parts are set up: one pending lesson file per correction, one row in `00-Meta/Lessons.md` per approved lesson, and one line in `00-Meta/Learning/uses.md` per use.

## Human check

Start a fresh session, ask for the rule before work begins, and watch whether the session follows it.
