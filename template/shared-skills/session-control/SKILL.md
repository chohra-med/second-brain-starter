---
name: session-control
description: Measures this machine's load (memory with compressed pages, swap, memory pressure, CPU load, heat, battery) and decides whether a heavy job or one more agent session may start now, must wait, or is refused. It gives the one capped command shape and the slot lock for heavy jobs. Use before starting a test suite, a mutation run, a typecheck, a build, a simulator, a virtual machine, browser automation or several agents at once, when the machine feels slow or has frozen, or when the person asks how many sessions or jobs can run.
metadata:
  scope: oss
---

# Session control

One script beside this file, `session-control.sh`, does the measuring, the classing and the locking. It needs only tools that ship with macOS, and for `run` a `timeout` command on the path: without `timeout` or `gtimeout` (from GNU coreutils) the wrapper refuses to start a job (exit 73). The thresholds and the reason for each are in the header of that script, which owns them. Do not copy them here.

Run the copy your client reads: `.claude/skills/session-control/session-control.sh` or `.agents/skills/session-control/session-control.sh`.

## Do not use this when

- The job is light: one test file, a lint of a few files, a search, a page build.
- The person asks why the machine froze in the past. That is an investigation of the system reports, not this skill.
- The machine is not a Mac. The script reads macOS counters only.

## Steps

1. **Measure.** Run `bash <skill folder>/session-control.sh measure`.
   Check: the last line starts with `CLASS=` and the exit code is 0 (green), 10 (amber) or 20 (red). Never judge memory from `ps`: its size column leaves out compressed pages, so a full machine looks empty. If the `largest:` line says processes are not readable, the class still holds for memory, swap, load, heat and battery, but the check for one very large process is skipped; say so in your reply.

2. **Decide.** Find the work in this table. A build is a native app build, a bundle for release, or a container image build.

   | Work | green | amber | red |
   |---|---|---|---|
   | Test suite, typecheck, lint of a whole project | start through step 3 | start through step 3, one at a time on the machine | do not start |
   | Mutation run | start through step 3, with the rules of step 4 | only when no other heavy job holds a slot | do not start |
   | Build | start through step 3, only when no slot is held | wait | do not start |
   | Simulator, emulator, virtual machine | start one if none is running; reuse a running one | ask the person first; their yes holds for the rest of that session until the class turns red or the machine restarts | do not start |
   | Browser automation | start | reuse an open tab, open no new window | do not start |
   | New agent session or sub-agent | at most 4 started together, then measure again | one at a time, and none that will run a heavy job | none |

   After a restart of the machine, open sessions one at a time and measure between two of them.
   Check: you can name the row and the column you used.

3. **Run a heavy job through the wrapper, never bare.**

   ```sh
   bash <skill folder>/session-control.sh run <kind> <seconds> -- <command>
   ```

   `<kind>` is `test`, `mutation`, `typecheck`, `lint` or `build`. `<seconds>` is the time limit: about three times the job's normal duration, and never more than 900 without the person's yes. The wrapper measures, takes a slot, ends the job and every process in its process group when the limit passes, and frees the slot. A process that starts its own session is not reached: after a run that used a simulator or a container tool, check with `pgrep -fl` for what is left. The job's standard input is empty. `<seconds>` is a whole number above 0.

   Keep the job itself small:

   | Runner | Add to the command |
   |---|---|
   | Node's built-in test runner | `--test-concurrency=2` |
   | Jest | `--maxWorkers=2 --watchman=false`, and never a watch mode |
   | A shell test script, a typecheck, a build | nothing; the time limit and the slot are the cap |

   Check the exit code: the job's own code means it ran. `75` means not started: wait at least one minute, go back to step 1, and after three tries tell the person. `124` means the time limit ended it; `137` after that time means the job ignored the first stop signal and was ended ten seconds later, which counts the same; `2` means wrong use (the usage line says what is expected). `73` means the lock folder or the `timeout` tool is not usable here: report it and stop. Never run the job another way after `75` or `73`.

4. **Mutation runs.** One mutant at a time, each through its own time limit of about five times the normal duration of that test file, and never more than 60 seconds (wrap each mutant you start yourself with `run mutation 60 -- <command>`; if the tool starts the mutants, wrap the whole tool once and set the per-mutant limit in the tool). End a hung mutant with `timeout`, or by signalling its whole process group. Never end it by killing only the test runner you spawned: the runner's child test process survives, keeps its parent's work and grows until the machine stops.
   Check: after the run, `pgrep -fl "<name of the mutant folder>"` shows nothing.

5. **Tell the person, in one or two lines.** The class and the numbers that caused it (the text after `because`), what you started, delayed or refused, and when you will measure again. If a process holds more than a fifth of memory, give its name, process id and size, and say that only they can stop it. When something would free memory (an idle virtual machine, a file watcher that has grown, unused browser tabs), name it as a proposal with the command for them to run.
   Check: the reply contains the `CLASS=` value and no claim that you stopped or changed anything.

## Locks

- A slot is a folder `slot-1` or `slot-2` in the lock folder the script prints with `session-control.sh slots`. All sessions of all clients share it. Green allows two slots, amber one, red none. A build needs both.
- Each lock holds its expiry time: the job's time limit plus a margin. After that time the next run takes the slot. A run that died therefore frees its slot by itself, and nobody removes a lock by hand.
- Never delete or edit a lock that has not expired, and never create one by hand to reserve a slot.

## What this skill never does

- It never kills, stops, suspends or renices a process that this run did not start. The wrapper ends only its own job, at its time limit.
- It never changes a setting of the system, a terminal, a browser, a virtual machine or an agent client, and it installs nothing.
- It never starts a watchdog, a login item or a scheduled job.
- It makes no outside request.
- Before any action that destroys or stops something, it stops and asks the person.

The wrapper has one opt-in guard: with `SESSION_CONTROL_MAX_GB=<n>` it also ends its own job when that job's processes together pass `n` GB (exit `76`). Use it only when the person says so.

## Example

A session wants to run a project's full Node test suite. `measure` prints `CLASS=amber because swap 2600 MB`. The row "Test suite", column amber, says one at a time. The session runs `bash .claude/skills/session-control/session-control.sh run test 600 -- node --test --test-concurrency=2`. Another session holds the only amber slot, so the exit code is `75`. The session tells the person "Load is amber (swap 2600 MB). The test suite waits for a slot; I measure again in two minutes", waits, and the second try runs.
