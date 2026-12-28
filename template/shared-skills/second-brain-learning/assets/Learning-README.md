# Learning: pending lessons and the use log

This folder is yours. Copy it once to `00-Meta/Learning/` in your workspace: this file as `README.md`, `uses.md` beside it, and three empty folders `pending/`, `approved/` and `rejected/`. Then add the three lines that `03-Resources/Procedures/learning-and-scaling.md` gives to `00-Meta/Working-Agreement.md`, so every session follows them. The rules live in that procedure; this file shows the shapes.

## What is here

- `pending/`: one file per captured correction, waiting for you. A pending lesson is a proposal, never a rule.
- `approved/` and `rejected/`: pending lessons after your answer. Never deleted.
- `uses.md`: one line each time a session follows a lesson from the lesson list (`00-Meta/Lessons.md`).

Keep this folder private. It quotes your own words about your own work, so it stays out of anything you share or publish.

## When a session writes one

When your message reads as a correction of what the session did. In Claude Code the optional correction reminder adds one line that says so; in any other tool the session decides. One correction, one file. The session writes it, then carries on with the task. It changes no rule at that moment.

## File name

`pending/<YYYY-MM-DD>-<short-slug>.md`, for example `pending/2030-01-15-tests-before-done.md`. The slug is two to five plain words. If the name exists, add `-2`.

## Shape

```markdown
# Pending lesson: <short title>

- When: <YYYY-MM-DD HH:MM, from the system clock>
- Session: <tool> · <session name>
- The person's words (verbatim): "<exact text, typos kept>"
- What the session did: <one or two lines, facts only>
- What was wanted: <one line>
- Cause guess: <missing step / not routed / read but skipped / stale or conflicting rule / preference / tool or file defect>
- Likely owner file: <path> › <heading>
- Proposed smallest fix: <one line; a check that fails beats a sentence>
- Evidence: <path, or "chat only">
- Status: pending
```

## Life cycle

1. **pending**: written by the session at the miss.
2. **approved**: you approve. The rule goes into its one owner (the likely owner file, or the one you name), with the date. A row is added to the lesson list with status `applied`. The file moves to `approved/` with `Status: approved, <owner path>, <lesson ID>`.
3. **rejected**: you reject. The file moves to `rejected/` with `Status: rejected, <date>: <your reason>`.
4. A comment from you changes the proposed fix; the file stays pending and is asked again.

`verified` is a status of the rule, not of this file. It needs a fresh session that follows the rule on a real task.

## Who may do what

- Any session may create a pending file, and edit its own file until you answer. It may not move, approve or delete one.
- Only your approval makes a lesson a rule.
- The correction reminder only reminds. It writes no file and no rule.

## How you see them

At every closeout and handover the session lists the files in `pending/`, newest first, with your words and the proposed fix, and asks you to approve, comment or reject each one.
