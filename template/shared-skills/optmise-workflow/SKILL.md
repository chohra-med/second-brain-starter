---
name: optmise-workflow
description: Finds where a finished or paused work session spent its time or repeated work, separates the waits that were needed from the ones that could move earlier or disappear, and proposes the smallest fix for the person's approval, saved as a dated workflow review the next session can read. Use when the person asks why a task or a merge took so long, where the time went, what slowed the work down, how to make the next run faster, for a workflow review at the end of a session, or types /optmise-workflow, even when they do not say "optimise".
metadata:
  scope: oss
---

# Workflow review

One job: answer three questions from evidence, in one saved note: what slowed this work down, what might help next time, and what needs the person's go.

A guess about lost time sends the next session after the wrong fix, so every number in the review comes from a timestamp, a log or a count, and anything else is marked as an estimate.

## Do not use this when

- The person wants the work itself done, for example "merge the pull requests". Follow the repository's own procedure for that. Use this skill when they ask how long the merges took or why.
- The question is about tokens or cost. Use `view-usage` or `usage-dashboard`.
- The session only answered a question and did no work. There is nothing to measure.

## Steps

1. **Rebuild the timeline.** Start from this session's actions and their times, its saved closeout or handover note, and the run or log links it already cites. Trace the longest chain from "the work was ready" to "the work was done". Count active work, waiting for a dependency or a free machine, and repeated attempts where the evidence tells them apart. Count overlapping time once. With no timestamps, use counts (attempts, reruns).
   Check: each interval has a source, and each estimate says it is one.

2. **Find what could move earlier or disappear.** For each real delay, name the event that caused it, what was already ready, and what actually held progress back: a dependency, an approval or a resource. A required check can take most of the time even when every minute of it was needed; say so instead of calling it waste. Keep a suspected cause apart from a proven one.
   Check: every delay you list names its cause and whether the evidence proves it.

3. **Propose the smallest fix for each cause.** Rank the fixes by the time they would likely save, how sure you are, and the effort. For each, give the evidence, the expected gain, the trade-off and how the next run will show whether it worked. Name who owns the change and the exact change that needs approval. Apply only a change the person already allowed; ask before you edit their workflow, rules or settings. When the evidence supports no fix, write that down: it stops the next session from searching again.
   Check: no workflow, rule or setting changed without the person's yes.

4. **Save once, where the next session will look.** Add a dated `## Workflow review` section to the closeout being written. With no closeout, use the task's progress note or project record. For a review that stands alone, save `00-Meta/Handovers/<session-name>-workflow-review-YYYY-MM-DD.md`. Record the measured delay or repeat count, the evidence, the decision state and the next check. When the review runs again for the same work, update that section instead of starting a new one. If a handover note is written, put the main finding and the open decision in it, with the review's path. Read the saved section back.
   Check: the saved section answers the three questions at the top of this skill.

## Example

Two checks ran side by side for four and seven minutes. Elapsed time for them is seven minutes, not eleven. A third check started three minutes after them: look in the log for what it waited for before you estimate what starting it sooner would save.

## Checklist

- [ ] Every number has a source or is marked as an estimate.
- [ ] Overlapping intervals count once.
- [ ] Needed waits are named as needed, not as waste.
- [ ] Each fix names its owner, gain, trade-off and next check.
- [ ] Nothing changed without the person's yes.
- [ ] One saved section, read back after saving.
