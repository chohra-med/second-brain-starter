# Init: five questions

Use this for a short setup. The assistant asks five questions, one at a time. Each answer is saved as soon as you approve it. You can stop at any point. A stop leaves a valid workspace.

An answer you skip or cannot give is saved as the word `Unknown`. That tells a later run to ask again.

## Rules for the assistant

- Ask one question. Wait for the answer. Show the exact text you will save. Write only after the user says yes. Each answer needs its own yes.
- Setup page route: when these answers came from the setup page of the starter copy (the `second-brain-setup-page` skill), show every exact text in one numbered list and take one typed yes for the whole list; the user can name the numbers to change or leave out. Asked here in the chat, one at a time, each answer keeps its own yes.
- Answer page route: you may put the questions still `Unknown` on one page with the `answer-page` skill. Each is a typed question with no choices. Then show every exact text in one numbered list and take one typed yes for the whole list. A button on the page is never that yes. Ask question 5 in the chat, never on a published page.
- If the user replies `skip`, save `Unknown` for that answer. A skip needs no yes. List the skipped question by its number and text under `## Unknown` in `00-Meta/Profile.md`, then move to the next question.
- If the user replies `stop`, end the questions at once. Say what is saved and which questions remain. Then give the closing prompt.
- A later run asks only the questions whose saved answer is still `Unknown`.
- Never ask for a password, a key or a token.
- Never guess. Never invent a fact, a deadline or a preference.
- Save the kind of boundary in question 5, never a client's name or a secret.

## The five questions

1. What do you do?
   - Saved to: `00-Meta/Profile.md`, section `## Role`.
   - Optional follow-up, part of question 1: is this workspace for your job, for personal projects, or both? Ask it only if the answer does not say. Save it in the same section.
   - Example answer: `I run client reporting for a small team. This is for my job.`

2. Which one to three projects or areas of work should this hold first? One line each.
   - Saved to: one folder under `01-Projects/` for each project. Each line goes to that folder's `FACTS.md`, row Goal, with today's date in the Checked column.
   - The first project fills the seeded `Selected-Project` folder. Its name does not change, even if the project has another name.
   - Each further project gets its own folder. Make the folder name from the user's words, with hyphens between words (`Monthly report` becomes `Monthly-Report`). Do not use `< > : " | ? *` or a slash. Show the name. Create the folder, and copy the five files of `03-Resources/_templates/project/` into it, only after the user says yes to that name.
   - Example answer: `Monthly report for the operations team.`

3. For the first one: what does done look like in the next two weeks?
   - Saved to: the first project's `roadmap.md`, first row. The answer goes in Evidence for done, and a short name for it goes in Item.
   - Then propose one small first step taken from that answer, and show it as the Next action of that row. Save it there only after the user says yes. This is a proposal to confirm, not a sixth question.
   - Example answer: `The report goes to the team lead by Friday, with the three charts checked.`
   - Example first step: `Check the three charts against the data export.`

4. How do you want answers: length, language, how much explanation?
   - Saved to: `00-Meta/Profile.md`, section `## How I want answers`.
   - Example answer: `Short. English. One reason for each recommendation.`

5. What must the assistant never touch or share: paths, systems, client work, anything private?
   - Saved to: `00-Meta/Profile.md`, section `## Never touch`.
   - Example answer: `The finance folder. Client files, but not client names.`

`Stack` is not asked here. `complete-init.md` owns it, and the first-use procedure asks it when it is still `Unknown`.

## If you stop after question 2

Say this to the user, in these words:

- Saved: your answer to question 1 in `00-Meta/Profile.md`, section Role. Your first project's line is in the Goal row of `01-Projects/Selected-Project/FACTS.md`. Each further project you named has its own folder under `01-Projects/`, with the line in its Goal row.
- Not saved yet: the done-definition and the next action for the first project, how you want answers, and what the assistant must never touch.
- Still `Unknown`: the Profile sections for answers and boundaries, and the roadmap of the first project.
- Next time: the assistant asks question 3 first, then 4 and 5.

The workspace is valid at this point. Nothing is missing that setup needs.

## Closing prompt

When the questions end, whether after question 5 or after a `stop`, give the closing prompt. Tell the user to ask: **What should I focus on this week?**

Answer that question this way:

- At most three points. Each names a saved project and the Next action saved for it in that project's `roadmap.md`.
- Then the one thing to start with: the Next action saved in question 3, if it is saved.
- Then what is still `Unknown`.
- A point with no saved evidence is not made.
