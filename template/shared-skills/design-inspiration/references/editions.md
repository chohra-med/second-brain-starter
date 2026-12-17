# Editions

This skill comes in two sizes. Copy this folder as is for the detailed edition. For the basic open edition, remove the files listed under "Detailed edition only" and nothing else.

## Basic open edition

| Part | Files |
|---|---|
| The skill | `SKILL.md` |
| Interview and brief | `references/interview.md`, `references/brief-schema.md` |
| The two profiles | `references/profile-board.md`, `references/profile-calm-system.md` |
| Contrast rules | `references/contrast-rules.md` |
| Page frames | `references/frames.md` |
| Fix catalogue | `references/fix-catalogue.md` |
| The script | `inspire.mjs` |
| This file | `references/editions.md` |
| Examples and tests | `examples/design-brief.example.json`, `examples/tokens.example.json`, `test/inspire.test.mjs` |

With the basic edition the person gets: the interview, a validated brief, two inspiration profiles as checkable rules, tokens derived from their own brand with a contrast gate, the fix catalogue as a checklist, the three page frames (dashboard, status, document) with their layout numbers and component shapes in `references/frames.md`, a best-effort scan of the finished page, and an honest PASS, FAIL or NOT CHECKED hand-over. It ships no page generator: step 5 of `SKILL.md` says so, and the page is built with the person's own project tools; there the frames in `references/frames.md` are the layout rules to follow, not generator input. Step 7 (look at desktop and phone pictures in both themes) still applies.

## Detailed edition only

The detailed edition adds the following. For the basic edition remove exactly these files and folders, nothing else.

- `references/new-profile.md`: the workflow that turns any design the person names into a checkable profile from its own public guidelines (the only part that reads the web, and only with the person's yes).
- `references/page-build.md`: the page-build safety rules (data file, template, generator; escaped data; hash-based policy; atomic write; output guard; rebuild gate; mutation evidence), the before and after screenshot procedure, and the drift check for a shared kit.
- `references/page-data-schema.md`: the format of the page data file.
- `templates/page.html`: the page template.
- `build-page.mjs`: the small page generator and its check.
- `examples/page.example.json` and `examples/page.example.html`: example data and the page built from it (status frame).
- `examples/page.dashboard.example.json`, `examples/page.dashboard.example.html`, `examples/page.document.example.json` and `examples/page.document.example.html`: the same for the dashboard and the document frame.
- `test/build-page.test.mjs`: the generator's tests.

Copy this folder as is for the detailed edition. For the basic edition remove the files listed above. Before copying, remove `.DS_Store` files (and any other hidden file) from the folder, then run `node inspire.mjs pack-check <folder>`: it lists every file that must not ship (hidden files, files over 1 MB, symbolic links, files this document does not name) and exits 3 if there is one.

## What works without the detailed files

`SKILL.md` says in step 3 what to do without `new-profile.md` (profile `none`) and in step 5 that no generator ships. `inspire.mjs` reads only `SKILL.md`, the two profiles, the fix catalogue and a custom profile file named in a brief, so it works in both editions. The test suite builds a basic copy in a temporary folder and checks that every file named in the remaining Markdown files exists.

## Keeping the editions in step

- One owner per fact: the rules live in the profile files, the defects in the catalogue, the steps in `SKILL.md`. The detailed files add depth and do not restate them.
- A pointer to a detailed-only file is written on a line that says "detailed edition", so a copy without it can be checked.
- A change to a shared file goes into both editions.
- After removing the detailed files, run `node --test test/inspire.test.mjs`. It reads this file to learn which files are optional, so it passes in both editions.
