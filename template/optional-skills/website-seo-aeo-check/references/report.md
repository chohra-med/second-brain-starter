# The report

One file, readable without tools and without this skill. If the workspace has a report template, use it. The order stays:

1. **The answer.** Three sentences: how is the website found today, what is the biggest gap, what should happen first.
2. **The three to five biggest gaps.** Each with its proof number and what it costs.
3. **What Google and the AI tools say today.** The counts with their base, one or two pictures, the sources they use.
4. **Small wins.** A table: what, where, before and after, owner, size, how to see that it worked.
5. **Larger work.** Short, with the question it answers.
6. **Decisions.** Each proposed change has Approve, Comment and Reject, with the text before and after side by side. Nothing counts as approved until the person chose it.
7. **What was not checked, and why.** Also what would be needed to check it.
8. **How it was checked.** Dates, number of pages, questions, repeats, and the limits.
9. **Evidence list.**

Rules for the text:
- Short sentences and plain words. Explain a technical word the first time.
- Say "live today" or "new version" with every finding.
- Mark a claim without proof.
- No ranking promise.
- Before you hand it over, search the files for local paths, user names, private mail addresses and keys. Page tools write local paths into comments.
- Look at the finished page as a picture, at a wide and a narrow width.

Next to the report: `findings.csv` with the fields of `evidence.md` (for the quote check the columns are `id`, `proof_file_or_address` and `proof_text`), and the question list with all answers. The recheck needs both.

## Recheck

Take `findings.csv` of the last report. For each repaired point: look again at the same place, write fixed, partly fixed, not fixed or cannot tell. Ask the same questions, the same number of times, with the same counting rule. Search engines and AI tools need days to weeks to read a page again, so write the date of the repair beside the result.
