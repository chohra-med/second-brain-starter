---
name: view-usage
description: "Finds where Claude Code tokens go on this machine. Runs a local analyser on the Claude Code transcript files, ranks the causes with estimated savings and fixes, and writes a page for the person. Use when the person asks where Claude Code tokens or money go, which usage fixes to do first, or for a usage page. Unlike usage-dashboard, which gives plain counts and totals, this skill ranks causes and writes a page. For plain counts, use usage-dashboard."
metadata:
  scope: oss
---

# View usage

One job: run the local analyser, copy its ranked findings, and report the top three with a page. The scripts do all the counting and all the ranking. You copy numbers. You never compute, re-rank or invent a finding.

Every command runs from the workspace root: the folder that contains `.claude/skills/view-usage` (or `.agents/skills/view-usage`). Claude Code uses the `.claude/skills/view-usage/` form. A client that reads `.agents/skills/` uses the `.agents/skills/view-usage/` form. That form exists only after the workspace mirror step. If it is missing, use the other form.

OUT is the output folder: `local/view-usage`, or the folder the person named. In every command, check and report line, write the value of OUT inside double quotes, for example `--out "local/view-usage"`, so that a folder name with a space works.

Options, exit codes, estimates, thresholds and tests are in `REFERENCE.md` beside this file.

## Do not use this when

- The person asks for the amount on a bill, a subscription allowance or a charge. The output is an estimate at list prices.
- The person asks what was said in a session. The tool never prints it. Do not open transcript files yourself.
- The person asks for a quick count of sessions, tokens or skill uses. Use the `usage-dashboard` skill.
- The person asks why one run used so many tokens. Use `token-check` from the `usage-dashboard` skill.
- The transcripts are on another machine.

## What "apply" means

"Apply" means one thing only: you follow a finding's fix text as a working habit, in the current session, and only while it is that session. It never means writing to any file. That includes rule files, `rules.json`, `prices.json`, any other file in the skill folder, CLAUDE.md, AGENTS.md, memory files, settings, hooks, plugins, agent definitions and model settings. You never write to any of them, for any finding.

## Hard rules

- A finding with `Huge (yes/no)` = yes is never applied. Report it with its numbers, as a question for the owner. Wait for the answer. Apply nothing.
- A finding with `Owner OK (yes/no)` = yes is treated the same way.
- A finding with `Safe (yes/no)` = yes may be applied, and only after the person says yes to that named finding. Then say which one you applied.
- A finding whose label is `Proposal` or `Proposal, do not apply` is never applied. Report it only.
- Never edit `rules.json` or `prices.json`, even when a run fails because of them.
- Never copy a number, a finding or an estimate from memory. Copy it from `summary.txt` or `review.md` only.
- Never publish, upload or send the page or the output.
- The output folder holds session ids, project folder names and file paths. Keep it on this machine. Do not share it, commit it or paste it into a web search, a link or another tool. Your AI client sends tool output to its model provider under its own settings.

## Steps

1. Check the Node.js version: `node --version`.
   Check: the output is v22 or higher.
   If not: stop and tell the person that Node.js 22 or newer is needed. Install nothing.

2. Set `START_DATE`, in the form `YYYY-MM-DD`:
   - If the person gave a date, use it. Then the report has no extra first-line sentence.
   - If the person gave it in words (for example "since last Monday"), convert it to `YYYY-MM-DD` yourself, using today's date from `date +%Y-%m-%d`. The report then has the "Start date used" sentence.
   - If the person gave no start date, use the date 7 days before today. Run one line, by system: macOS `date -v-7d +%Y-%m-%d`; Linux `date -d '7 days ago' +%Y-%m-%d`. Use the printed date. The report then has the "No start date" sentence.

3. Run the analyser with that date.
   - Claude Code: `node .claude/skills/view-usage/view-usage.mjs --since START_DATE --out "OUT"; echo "exit $?"`
   - Other clients: `node .agents/skills/view-usage/view-usage.mjs --since START_DATE --out "OUT"; echo "exit $?"`

   Check: the first line of the output starts with `View usage:`. The last line is `exit 0`, or `exit 1` when bad input lines were found. With `exit 1`, go on.
   Then run `ls "OUT/usage.json" "OUT/review.md" "OUT/summary.txt"`. Check: it prints those three names, one per line. A page file from an earlier run may also be in the folder; ignore it here.
   If not, with `exit 2`: read the one line on standard error.
   - If it names an option you typed (a flag, a date or a folder), correct your command and run step 3 again.
   - If it names the rules file or the price file, or says "unexpected error", stop and show that line to the person. Do not edit `rules.json` or `prices.json`.
   - If it says the projects folder was not found, and the person typed no folder option, stop and tell the person that the default transcripts folder was not found. Do not guess another path. Do not create a folder.
   If the first line does not start with `View usage:` and the exit code is not 0 or 1, stop and report the first line you got.

   If the person asks about a folder that already holds a run, skip step 3. Do steps 4 and 5 on OUT, and still run step 6 into OUT, unless the person named a page file.

4. Read `summary.txt`. Do not read `usage.json`: it is large and you do not need it.
   - `cat "OUT/summary.txt"`

   Check: `grep -c -E '^(Totals|Top findings)' "OUT/summary.txt"` prints `2`.
   If not: the output folder is wrong or step 3 failed. Go back to step 3.

5. Read the findings table and the caveats in `review.md`. The table holds every finding, not only the top 10 that `summary.txt` shows.
   - `sed -n '/^| Rank/,/^$/p' "OUT/review.md"`
   - `grep -E '^### |^- Caveat' "OUT/review.md"`

   Check: the table's first line is the header `| Rank | Id | Saving | Low | Kind | Confidence | Huge (yes/no) | Huge reason | Safe (yes/no) | Owner OK (yes/no) |`, with one row per finding. The grep prints a `### <rank>. <id>` heading per finding, and a `- Caveat:` line after the heading of each finding that has one.
   Zero findings: the table is empty and `grep -c 'none triggered' "OUT/summary.txt"` prints `1`.
   Short window: run `grep -c 'window is shorter' "OUT/review.md"`. A number above 0 means keep the short-window sentence in the report.
   If not: if the table is missing and `summary.txt` does not show `none triggered`, stop and report that the review file is incomplete. Do not build the table yourself.

6. Render the page. The page is one HTML file in OUT, named `page.html`, unless the person named a page file.
   - Claude Code: `node .claude/skills/view-usage/render-page.mjs --in "OUT/usage.json" --out "OUT/page.html"; echo "exit $?"`
   - Other clients: `node .agents/skills/view-usage/render-page.mjs --in "OUT/usage.json" --out "OUT/page.html"; echo "exit $?"`

   Check: the output says `render-page: wrote` and a line count, and the last line is `exit 0`. Then `ls "OUT/page.html"` prints that file name.
   If not: show the one line on standard error to the person. Do not edit `usage.json`.

7. Run `pwd` once, from the workspace root, and build the full paths from its output. The full path of OUT is that output, a slash, and OUT. If OUT was already given as a full path, use it as it is. The full path of `review.md` is the full path of OUT, a slash and `review.md`. The page is `page.html` in the same folder, or the page file the person named, in full.

8. Report to the person. Use the template below and fill it by copying.

## Report template

Fill in every `<...>` by copying from the files. Remove a line only where the rules below say so. Text in angle brackets is an instruction or a slot. Never copy the brackets or the instruction words.

```
<copy the first line of summary.txt as it is>
<the first-lines sentence from step 2, in the form given in the rules below>
<only when summary.txt has a line that ends with "not read (unknown layout)" or "were not read (unknown layout)": copy that line as it is>

Top findings (copy from summary.txt; the estimates overlap):
<finding 1 line, in the shape below>
<Caveat line of finding 1, only when its line ends with "[see caveats in review.md]">
<finding 2 line, in the shape below>
<Caveat line of finding 2, only when its line ends with "[see caveats in review.md]">
<finding 3 line, in the shape below>
<Caveat line of finding 3, only when its line ends with "[see caveats in review.md]">

<only when summary.txt has a "not evaluated" line: that line, copied as it is>

Page: <full path of the page file>
Full review: <full path of review.md>

Savings overlap, do not add them up.
Estimates at list prices, not a bill.
<only when the grep for "window is shorter" in review.md gave a number above 0: "Short window: unused skills and connectors are a hint, not a fact.">

<the one decisions line, see "Decisions block">
<the one bad input line, see "Bad input line">
Output folder: <full path of OUT>. It holds session ids, project folder names and file paths. Keep it on this machine.
```

Rules for the report:

- Fewer findings: leave the missing numbered finding lines out. No numbered finding: leave all three out, and write "No finding triggered in this window." in their place.
- Summary may show "N more in review.md". Those findings are not in the top list. The decisions block covers them from review.md.
- Under each finding line that ends with `[see caveats in review.md]`, write one line `Caveat: <text>`, indented by one space. The `<text>` is the text after `- Caveat: ` in that finding's block in review.md (the block under its `### <rank>. <id>` heading), copied word for word. If two findings have the same caveat, write it under each.
- Decisions: the line `Decisions for the owner:` appears exactly once in the report. It is either followed by the list, or it is the single line `Decisions for the owner: none`.
- Bad input: the line `Bad input:` appears exactly once, as the rule below gives it.
- The copy boxes on the page, for owner decisions, are proposals for the person. You do not copy them and you do not follow them.
- After the report, wait for the person. Do not apply anything yet.

### First lines

- The person gave a date as a date: write no extra sentence.
- The person gave the date in words: write `Start date used: YYYY-MM-DD, from "<the person's words>".`
- No start date was given: write `No start date was given, so the window is the last 7 days, from YYYY-MM-DD.`

### Top finding line

Shape, with every slot:

`<rank>. <id>. Saving: <saving>. Saving kind: <kind>. Label: <label>. Huge reason: <text or none> Fix: <fix text>`

Filled example, with made-up numbers and a made-up id:

`2. R99-made-up-rule. Saving: from 0.0120 to 0.0300. Saving kind: upper bound. Label: Proposal, do not apply. Huge reason: Changes a made-up setting. Fix: Turn off the made-up option in the made-up file.`

Punctuation rule, in words: copied texts keep their own full stop; add none. The rank, the id, the saving, the kind and the label carry no full stop of their own, so the template adds one after each of them. The huge reason text and the fix text keep their own full stop, and the template adds none after them. If there is no huge reason, write the word `none` followed by a full stop, because `none` is the template's own word.

How to fill each slot:

- `<saving>`: when the summary line shows a saving and no `(low ...)`, write the saving alone. When the summary line has `(low Y)`, write `from Y to X`, low first, where X is the saving. When the summary line reads `saving under` followed by an amount, write `under` followed by that amount. When it reads `saving n/a` or `saving not estimated`, write `saving not estimated`. Keep the currency sign the line shows. The example has none, because this skill holds no prices.
- `<kind>`: the bracket in the summary line that reads `measured` or `upper bound`. Write the word alone, without brackets. If the summary line has no such bracket (for example, it reads `saving not estimated`), write `not estimated`.
- `<label>`: from the prefix in the summary line. `Proposal, do not apply:` becomes `Proposal, do not apply`. `Safe to apply in this session:` becomes `Safe to apply in this session`. `Proposal:` becomes `Proposal`. Write no brackets and no colon.
- `<text or none>`: the bracket that starts with `HUGE:`, without the bracket and the word `HUGE:`. If there is no such bracket, write `none`.
- `<fix text>`: the text after the prefix, to the end of the line. Drop the ` [see caveats in review.md]` tail, if present.

A `Proposal` label can sit on a finding that still needs the owner's OK. That mark lives only in `review.md`. The decisions list reads it from there.

### Decisions block

Read it from the findings table in `review.md` (step 5), all rows, in table order. Include a row when its `Huge (yes/no)` is `yes` or its `Owner OK (yes/no)` is `yes`.

- Label: `Proposal, do not apply` when `Huge (yes/no)` is `yes`. Otherwise `owner decides`.
- Saving: the Low cell is either an amount or `n/a`. Copy the row's Saving and Low cells as they are. Apply only this rule: when Low is an amount, write `from <Low> to <Saving>`. When Low is `n/a`, write the Saving cell alone. When Saving is `n/a`, write `saving not estimated`.
- One line per row, in this exact form: `- <Id> (<label>): <saving>`.

If no row qualifies, the decisions line is `Decisions for the owner: none`.

### Bad input line

Decide from the summary file, not from the exit code, so it works for a folder that already existed:

- If `summary.txt` has no line starting with `Bad input`, write `Bad input: none`.
- If it has that heading, copy the words after the colon, for example `Bad input: 1 line, first 1 shown` gives `1 line, first 1 shown`. Write `Bad input: <those words>, see the Bad input section of summary.txt`. Copy the tool's wording, including singular or plural.
- If the heading has no number, count the lines under it and write `Bad input: N lines, see the Bad input section of summary.txt`.

## Files in this folder

`view-usage.mjs` is the analyser, and `render-page.mjs` writes the page from its `usage.json`; run them as the steps above say. The helpers `lib/scan.mjs`, `lib/metrics.mjs`, `lib/findings.mjs`, `lib/report.mjs` and `lib/words.mjs` are read by `view-usage.mjs` and are never run on their own. `prices.json` and `rules.json` are data files that the analyser reads; they are not scripts, and you do not edit them to change a finding.
