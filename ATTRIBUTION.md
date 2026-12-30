# Attribution

PARA and CODE are methods created by Tiago Forte. This starter explains them in its own words and does not reproduce his course material.

James Croft's MIT-licensed second-brain template helped establish the idea that a readable Markdown template can be shared openly. This package contains the starter's own files and the bundled third-party folders listed below. The starter's own files are original. They copy no code or template content from James Croft's template, and they do not imply endorsement by James Croft.

See [PARA-CODE.md](template/03-Resources/PARA-CODE.md) for the working definitions used here.

## Bundled third-party skill: icm-architect

The `icm-architect` skill in [template/shared-skills/icm-architect/](template/shared-skills/icm-architect/SKILL.md) was written by Jake Van Clief. Its upstream repository is https://github.com/RinDig/icm-architect and the files here were copied unmodified from commit `e16cafe6a664dcf6d787a726b452adba77d913f4`. It is MIT-licensed. The upstream [LICENSE](template/shared-skills/icm-architect/LICENSE) file ships inside the bundled folder and is installed with the skill.

The skill applies the Interpretable Context Methodology described in the ICM paper by Van Clief and McDermott (arXiv:2603.16021).

This starter's own differences from the method live in the separate `second-brain-icm` skill, so the bundled files stay identical to upstream. Bundling the skill does not imply endorsement of this starter by Jake Van Clief or the paper's authors.

## Bundled third-party skill: humanizer

The `humanizer` skill in [template/shared-skills/humanizer/](template/shared-skills/humanizer/SKILL.md) was written by Adam Boudjemaa. Its upstream repository is https://github.com/Aboudjem/humanizer-skill, subpath `skills/humanizer`, and the files here were copied unmodified from commit `a58df065367550b6ce40ff3f648335018d8e0589`. It is MIT-licensed. The upstream subfolder has no licence file of its own, so the repository's root [LICENSE](template/shared-skills/humanizer/LICENSE) was copied next to the skill unchanged. That file is installed with the skill.

## Optional third-party skill: watch

The `watch` skill in [template/optional-skills/watch/](template/optional-skills/watch/SKILL.md) was written by Bradley Bonanno. Its upstream repository is https://github.com/bradautomates/claude-video, subpath `skills/watch`, and the files here were copied unmodified from commit `03ceb42f7fa2c4439aca01752118044baabffb8f` (version 0.3.2). It is MIT-licensed. The upstream [LICENSE](template/optional-skills/watch/LICENSE) file ships inside the folder; keep it with the skill if you add it. The upstream packaging script `scripts/build-skill.sh` and the plugin's session-start hook were left out. [SOURCE.md](template/optional-skills/watch/SOURCE.md) beside the skill records this and says what the Gemini engine and the Groq and OpenAI backends send to those services. The initializer does not install this skill, because its setup script downloads and runs an installer from the internet; the README says how to add it by hand. Shipping the folder does not imply endorsement of this starter by its author.

## Optional skill: website-seo-aeo-check

The `website-seo-aeo-check` skill in [template/optional-skills/website-seo-aeo-check/](template/optional-skills/website-seo-aeo-check/SKILL.md) was written for this starter. Two open collections gave ideas, and no script of theirs is included: [marketingskills](https://github.com/coreyhaines31/marketingskills) by Corey Haines (MIT) and [amazing-seo-skill](https://github.com/metawhisp/amazing-seo-skill) (Apache 2.0). Both licences ship inside the folder, and [credits.md](template/optional-skills/website-seo-aeo-check/references/credits.md) says what each gave. The initializer does not install this skill. Shipping it implies no endorsement by the authors of those collections.

## Optional skill: product-3d-object

The `product-3d-object` skill in [template/optional-skills/product-3d-object/](template/optional-skills/product-3d-object/README.md) was written by the author of this repository and is MIT-licensed; its [LICENSE](template/optional-skills/product-3d-object/LICENSE) ships in the folder. The folder also carries other people's work, unchanged unless said: [three.js](https://github.com/mrdoob/three.js) r160 (`three.module.min.js`, and `BufferGeometryUtils.js` and `RoundedBoxGeometry.js` with the import path changed, MIT, its licence is `assets/template/js/THREE-LICENSE.txt`), and the fonts Hanken Grotesk and Instrument Serif as subsets (SIL Open Font License 1.1, the licences are in `assets/template/fonts/`). `assets/template/js/letters.js` holds outlines of Hanken Grotesk, made with `scripts/letters.py`. The initializer does not install this skill.

## Optional skill: ai-wrapped

The `ai-wrapped` skill in [template/optional-skills/ai-wrapped/](template/optional-skills/ai-wrapped/README.md) was written by the author of this repository and is MIT-licensed; its [LICENSE](template/optional-skills/ai-wrapped/LICENSE) ships inside the folder. The ten sound files in `assets/sfx/` are by Kenney (https://kenney.nl), released as CC0-1.0, from the Casino Audio and UI Audio packs; [SOURCES.txt](template/optional-skills/ai-wrapped/assets/sfx/SOURCES.txt) names each. No music is included. The pictures in `docs/images/` are rendered from the skill's invented sample data. The rendered pages load the Instrument Serif and Hanken Grotesk fonts from Google Fonts; no font file is bundled. The tool names it reports belong to their owners, and shipping the skill implies no endorsement by them. The initializer does not install this skill.

## Optional third-party skill: api-anything

The `api-anything` skill in [template/optional-skills/api-anything/](template/optional-skills/api-anything/SKILL.md) was written by Tianjun Zheng. Its upstream repository is https://github.com/goodnight000/api-anything, subpath `skills/api-anything`, and the files here were copied unmodified from commit `20cb677039fcfe92d3d9c777aa9362e30ff1fdb8`. It is MIT-licensed. The upstream subfolder has no licence file of its own, so the repository's root [LICENSE](template/optional-skills/api-anything/LICENSE) was copied next to the skill unchanged. Keep that file with the skill if you add it.

The initializer does not install this skill. The README says how to add it by hand. The skill tells your AI client to drive the `api-anything` command, which turns a website into calls you can make directly. That command is separate software, the starter does not bundle it, and its licence is set by its own project. The skill also gives `npx -y github:goodnight000/api-anything` as a way to run it: that line fetches whatever the project's default branch holds at that moment and runs it without asking, so no install step stands in the way. The command's `login` step can import cookies from your everyday browser. Read the skill, and check the command's licence and code, before you add it or let your client run it.

## Original skills: grill-me, readme-generator, graphify, writing-skills, usage-dashboard and scroll-story-component

The skills `grill-me`, `readme-generator`, `graphify`, `writing-skills`, `usage-dashboard` and `scroll-story-component` in `template/shared-skills/` were written for this repository by its author. They are original to this repository and are licensed under the repository's own MIT licence, see [LICENSE](LICENSE). `writing-skills` points to an optional outside `skill-creator` folder and does not copy it. `scroll-story-component` includes its own runtime, `assets/scroll-story.tsx`, written by the same author and under the same MIT licence. For `graphify`, the outside tool it describes is separate software, as the note below explains.

## Fonts in the README diagrams

The four diagrams `docs/images/*-pen.svg` carry subsets of the fonts Patrick Hand and Kalam, both under the SIL Open Font License 1.1 (https://openfontlicense.org). The drawings were made for this repository, with rough.js 4.6.6 (MIT); no code of it is inside the files.

## Optional companion: graphify

The `graphify` skill in [template/shared-skills/graphify/](template/shared-skills/graphify/SKILL.md) is written for this starter. It describes how to use an outside tool at https://github.com/Graphify-Labs/graphify. That tool is separate software. It is not bundled and not installed by this starter, and its licence is set by its own project. Check that licence before you install the tool. The skill works only if you install the tool yourself.

## Bundled third-party system: Spec Harness

[Spec Harness](vendor/spec-harness/README.md) was written by Malik Chohra. Its upstream repository is https://github.com/chohra-med/spec-harness-oss and the files in `vendor/spec-harness/` were copied unmodified from commit `38e266b81e7b2e7247dfa2eea79821f754b04901`, harness version 0.7.0. It is MIT-licensed, and the upstream [LICENSE](vendor/spec-harness/LICENSE) ships inside the vendored folder.

The copy is not part of the workspace template. The `connect` command reads the vendored install manifest and the files it names, and writes rendered copies of them into a repository you name. No code in `lib` or `bin` starts a process, so the vendored shell scripts are never executed; `bin/loop.sh` is copied as bytes only. `vendor/SPEC-HARNESS-PIN.json` records the commit, tree and a SHA-256 for every vendored file, and `test/vendor.test.mjs` checks the folder against that record.
