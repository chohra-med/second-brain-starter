# View usage: reference

Reference for `SKILL.md`. The procedure is in `SKILL.md`. This file holds the options, the exit codes and what the analyser never prints.

## Filters

| Option | What it does |
|---|---|
| `--projects-dir DIR` | Read this folder of transcripts. The default is the Claude Code projects folder in the home folder. |
| `--since DATE` | Keep calls from this date, UTC, both ends included. Form `YYYY-MM-DD`. |
| `--until DATE` | Keep calls up to this date, UTC, both ends included. |
| `--since-by call\|start` | `call` (default) keeps single calls in range. `start` keeps whole sessions that started in range, which matches `usage-dashboard`. |
| `--project TEXT` | Keep project folders whose name contains TEXT. |
| `--session ID` | Keep sessions whose id starts with ID. Repeat for more sessions. |
| `--top N` | Rows per table in the text output. Default 10. `0` shows all. |
| `--labels none\|keys` | `none` (default) shows short session ids. `keys` also shows ticket keys, from the session title or, when there is none, from the project folder name. |
| `--prices FILE` | Use another price file. The default is `prices.json` beside the script. |
| `--rules FILE` | Use another rules file. The default is `rules.json` beside the script. |
| `--out DIR` | Write `usage.json`, `review.md` and `summary.txt` into DIR, and create DIR if missing. Without it nothing is written. |
| `--json` | Print the whole result as JSON on standard output. Do not use it in this skill: the output is large. |
| `--help` | Print the options. |

## Exit codes

- `0`: clean run.
- `1`: the run finished, but some transcript lines were bad input. They are listed in `summary.txt` under the `Bad input` heading.
- `2`: wrong use. Nothing is printed on standard output. One line on standard error says what is wrong.

## What it reads and never prints

- It reads the transcript files in the projects folder, the price file and the rules file. It follows no symbolic link below the projects folder.
- It writes only into the `--out` folder, and only when you pass `--out`.
- It opens no network connection and starts no other program.
- It never prints a prompt, an answer, thinking, a tool command, a tool result, a hook output or a session title.
- The output folder holds session ids, project folder names and file paths. Keep it on this machine.

## Estimates

- A cost is tokens multiplied by list prices. It is not a bill and not an allowance.
- A saving marked `upper bound` is the most the fix could save, not a measured amount. A low figure, when shown, is the bottom of the range.
- A short window makes the unused skill and connector findings a hint, not a fact. The limit is set in `rules.json`.
- `prices.json` holds the prices and says where they came from in its `asOf` and `source` fields. Only the owner changes it, and only with a dated source.
- A model with no price is counted in the tokens, and its cost shows as no price.
- A call that a resumed session repeats in a second transcript file is counted once per session. So the call count can be slightly lower than the count from `usage-dashboard`.

## Thresholds and rules (owner only)

- The constants are in the `metrics` block of `rules.json`, beside the script. Each rule's own thresholds are in its `threshold` field there. The owner edits them in that file.
- The agent never edits `rules.json` or `prices.json`. A rule that does not trigger is listed under findings not triggered in `usage.json`. Do not add rules yourself.

## For the maintainer: tests

The tests are not installed in a workspace. They live in the starter repository's `test/` folder, as `test/view-usage-*.test.mjs`, and run from that repository's root: `node --test test/view-usage-*.test.mjs; echo "exit $?"`.
Check: the last lines show `ℹ fail 0` and the last line is `exit 0`. A run with a failing test is not a valid run of this skill. Report it first.

## Example (moved from SKILL.md)

The person asks which Claude Code usage fixes to do first, for the period that starts on a day they name. Set START_DATE to that day, run steps 3 to 8 in order, and fill the report template. Apply nothing yet. If the person then names one finding, apply it only when its `Safe (yes/no)` is `yes`, and say which one you applied.
