# FAQ, Boundaries, and Glossary

Supporting details moved out of [README.md](README.md) to keep the front page short and fast to scan.

## Not claimed here

This repository does not ship: an automatic handover at 60% of the context, a safety net of pre-hooks that blocks the AI from touching keys, API-first tooling in place of MCP, or a built-in Obsidian graph. [`api-anything`](template/optional-skills/api-anything/SKILL.md) (optional) turns a site into direct API calls, and `security-check` reads hook folders, but neither is that guarantee.

## How the assistant asks you things

When several decisions, drafts or setup questions wait for you, ask for an answer page. You pick or type, then the answer goes back to the assistant:

| Your tool | What you do |
| --- | --- |
| It can publish a Claude artifact page, and you say yes to storing your answers on claude.ai (experimental: not yet confirmed on a live page) | Press **Send**, then tell the assistant to read your answers if it has not reacted. **Copy answers** stays on the page. |
| It cannot, or you say no | Open the local page, press **Copy answers** and paste the text into the chat. |
| No page can be opened | Reply to the numbered questions in the chat. |

The [answer-page skill](template/shared-skills/answer-page/SKILL.md) holds the rules. An answer picks among the listed choices; a push, a send, a payment or a delete still needs a yes you type.

## One job path: publish one article

A long list of skill names gives no first step. This path uses four skills, in this order, from idea to record. Use it in an installed workspace and name your project when you ask.

| Step | Say this to your assistant | Skill | What you have afterwards |
| --- | --- | --- | --- |
| 1 | Capture this article idea in my project. | [`second-brain-capture`](template/shared-skills/second-brain-capture/SKILL.md) | One roadmap row with an owner, the proof needed for done and a next action. |
| 2 | Grill me on this article. | [`grill-me`](template/shared-skills/grill-me/SKILL.md) | The unclear points settled, one question at a time, with each answer written down. |
| 3 | Check this document before I publish it. | [`writing-check`](template/shared-skills/writing-check/SKILL.md) | Scores, each claim with its source or marked unchecked, and two rewrites on a local page. |
| 4 | The article is published at this link. Close it in my project. | [`second-brain-close`](template/shared-skills/second-brain-close/SKILL.md) | A progress entry, and a roadmap status that matches the evidence. |

You write the draft between steps 2 and 3, with or without the assistant. After step 3 you pick a version and publish it yourself. Skip step 2 when your idea is clear and your notes agree. Step 3 runs `humanizer` for you.

## Day 1, day 7 and day 14

- **Day 1:** Start. Finish one small result and check it.
- **Day 7:** Run the [weekly review](template/03-Resources/Procedures/review.md).
- **Day 14:** Add your first own skill with `writing-skills`.

## Verify, update and roll back

Verify checks the files the starter manages. Run it after setup and after any update. Personalizing a managed record intentionally creates baseline drift. A managed record is a file the starter installs and verify checks, and baseline drift is the difference you leave in it on purpose. Verify names that path and exits nonzero. That is not proof of damage: review the named paths. To undo one applied change, run `rollback` with its receipt ID. The output labels and recovery steps are in [verify, update and roll back](docs/verify-update-rollback.md).

## Glossary

- **Plan:** the list of files the setup will create, change or leave alone. Nothing is written until you approve it.
- **Digest:** a fingerprint of one exact plan. You type it to approve that plan and no other.
- **Managed block:** the marked section the starter owns inside `AGENTS.md`, `CLAUDE.md` or `.gitignore`. Your own text stays outside it.
- **Receipt:** the record of one applied change, with an ID.
- **Rollback:** undoes the changes of one receipt. It refuses if you edited a file that receipt wrote.
- **Verify:** checks that the managed files still match what was installed.
- **Connect:** registers one repository you name with the workspace. It can stage Spec Harness, a set of agent rules and commands, into that repository.
- **Skill:** a folder with a `SKILL.md` file. An assistant loads it for one kind of task.

## License and boundaries

The starter's own files are licensed under the [MIT License](LICENSE). You may use, copy, modify, publish, distribute, sublicense and sell copies of those files under those terms. Keep the copyright and license notices with substantial copies. Bundled third-party folders keep their own licences, listed in [ATTRIBUTION.md](ATTRIBUTION.md): `icm-architect`, `humanizer` and `watch` are MIT-licensed by other authors, and the vendored Spec Harness is MIT-licensed too.

This is the free Second Brain foundation. It contains the folder layout, the per-project workflow, manual procedures, the local initializer and the `connect` command. It does not include any paid layer, a private application, a search of your disk for repositories (`workspace-plan` lists only the folders directly inside one parent folder you name, and `connect` registers one repository you name), a cloud-only assistant without local file access, a support call, installation service or outcome guarantee.

This package also bundles Spec Harness under `vendor/spec-harness/` with its own MIT license. The `connect` command stages its files into a repository you name. No code in `lib` or `bin` starts a process, so the starter never runs the vendored shell scripts. See [ATTRIBUTION.md](ATTRIBUTION.md).

Read [PRIVACY.md](PRIVACY.md), [ATTRIBUTION.md](ATTRIBUTION.md), and [CONTRIBUTING.md](CONTRIBUTING.md) before sharing a copy.

## Remove the starter

To remove the starter, first keep any Markdown files you want to retain. Then delete your copied workspace and, if you used Git, your local clone. Removing a local copy cannot revoke rights granted by the MIT License, or by the bundled folder licences listed in [ATTRIBUTION.md](ATTRIBUTION.md), for copies you already received.
