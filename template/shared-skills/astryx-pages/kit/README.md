# Astryx page kit

Plain HTML and CSS with Astryx-style token names and page structure. No React, no package, no network. A theme file holds every colour. One stylesheet of components reads only that theme. A builder joins theme, components, script and a page body into one HTML file that opens from disk.

The procedure and the rules are in `../SKILL.md`. What the kit borrows from the Astryx design system is in `NOTICE.md`.

**Contents**: [Files](#files), [Commands](#commands), [Theme and tokens](#theme-and-tokens), [Parts](#parts), [Review page](#review-page), [Scene review page](#scene-review-page), [Report page](#report-page), [Limits](#limits).

## Files

| File | Purpose |
|---|---|
| `build-page.mjs` | Joins a theme, the components, the script and a page body into one HTML file, and checks the result. The same inputs give the same bytes. |
| `asx-components.css` | The components. Only `var(--...)` tokens, no colour value. Every class starts with `asx-`. |
| `asx-page.js` | One small script: copy buttons, tabs, the native dialog, the notes box, two-way choices with "Copy my decisions", stacked tables, the outline marker. No network. |
| `theme-sample.css` | The neutral sample theme (greys and one blue), light and dark. Used when the person has no theme of their own. |
| `sample-Brand.md` | The neutral sample brand file the sample theme was made from. It shows the brand file format. It is not a real brand. |
| `templates/review-page.html` | The default for a page on which the person decides: one card per decision with Approve, Comment and Reject. |
| `templates/report-page.html` | A long report for a reader with five minutes: the answer, the decisions and the ranked findings first, the rest closed. |
| `templates/scene-review-page.html` | One reel or film, one card per scene: the person checks it scene by scene. |
| `layouts/` | The styles, the script and the checks of these three pages. The builder adds them only to a page with `data-asx-layout="review"`, `"report"` or `"scenes"`. |
| `templates/status-first-page.html` | A status page that lives over several rounds. |
| `templates/archive-page.html` | The history of one status-first page: finished work, newest round first. |
| `templates/communication-page.html` | A one-time decision and status page. |
| `test/layouts.test.mjs` | The build checks of the review, report and scene review page, and real clicks in headless Chrome. The clicks are opt-in in the same way. |
| `test/asx-page.test.mjs` | Clicks the page script in headless Chrome. It starts a browser, so it is opt-in: it skips every test unless `ASX_BROWSER_TEST=1` is set and Chrome is found. |

Not in this kit: the theme generator `brand-to-theme.mjs` with its contrast gate, and the dashboard template. They are part of the paid `astryx-pages-builderos` overlay.

## Commands

Node 22 or newer. Run from this folder.

```sh
# Build from a template copy (a whole page with markers)
node build-page.mjs --theme theme-sample.css --body <your copy> --title "<two to four words>" --out <page.html>

# Build from a fragment: markup only, optionally starting with <style data-asx-page>...</style>
node build-page.mjs --theme theme-sample.css --body <body.html> --title "<two to four words>" --out <page.html>
```

The builder refreshes the theme, the components, the font block and the script between their markers, and sets the title and `data-astryx-theme`. The font block holds a comment only: no web font is linked.

It fails (exit 1) when:

- a `var(--x)` has no definition in the theme, the components or the page block;
- a colour value (hex, `rgb(`, `hsl(`) sits in the components, the page block or an inline style;
- the page has more or fewer than one style block;
- the theme makes the page link a web font;
- an `asx-bars` row or an `asx-share` part has no text label;
- a review, scene review or report page misses a part it needs (see the three sections below);
- a status-first page has its parts out of order, a part named otherwise, a part twice, no `needs` or `notes`, a done item under `needs`, or no archive line that names a page.

It warns (exit code unchanged) on a lead over 40 words, a path printed twice in one card, and a decision in the open form.

## Theme and tokens

A theme is a set of CSS custom properties under `:root[data-astryx-theme="<slug>"]`. Dark values are written twice: under `@media (prefers-color-scheme: dark)` guarded by `:root:not([data-theme="light"])`, and under `:root[data-theme="dark"]`.

Astryx token names used, and no others: `--color-background-surface`, `--color-text-primary`, `--color-border`, `--font-family-body`, `--radius-inner`, `--radius-element`, `--radius-container`, `--spacing-1` (4 px), `--shadow-low`, `--shadow-med`, `--shadow-high`. Every other value has a `--page-` name, so no made-up name pretends to be an Astryx name.

Chart colours are `--page-series-1`, `--page-series-2` and `--page-series-3`. Each must reach 3:1 on the page ground and on the surface. They are not required to reach 3:1 against each other, which is why every bar row and share-bar part carries a text label.

Statuses: needs you, waiting, in progress, to do, done, blocked. Each shows its word and an icon. The waiting icon is a pause sign and the in-progress icon a half-filled ring, both drawn in CSS. Two surface levels only: the page ground and one surface on it.

To make a theme by hand, copy `theme-sample.css`, change the slug in the three selectors, and change the values. The brand file format the sample follows: a `## Visual` part with `### Colours`, `### Type`, `### Spacing`, `### Controls` and `### Themes`. The Colours table has the columns Name, Light value, Dark value, Use, Text colour on it.

## Parts

| Class | Use |
|---|---|
| `asx-wrap`, `asx-main`, `asx-header`, `asx-section` | The page frame: a hairline, a heading and content on the ground. |
| `asx-lead` with `asx-lead__answer` | The answer first, 40 words at most. |
| `asx-banner` (`is-info`, `is-warning`, `is-positive`, `is-negative`) | One status line for the page. |
| `asx-badge` (`is-you`, `is-wait`, `is-prog`, `is-todo`, `is-done`, `is-block`) | A status as word, colour and icon. |
| `asx-card` | A surface with a title, one meta line and a copy row. |
| `asx-decision` | The compact decision: badge and id, the question, the recommendation, then one `<details class="asx-fold">` holding `__why`, `__alt` and `__after`. |
| `asx-copyrow` with `data-copy` | Text or a command with a copy button. `data-plain` copies plain text. |
| `asx-table`, `asx-table is-stack`, `asx-id` | A table. `is-stack` turns each row into a card below 480 px. `asx-id` is a short key column. |
| `asx-path` | A file path, shown once per card. |
| `asx-stats` > `asx-stat` (`__label`, `__value`, `__note`) | Headline numbers. |
| `asx-figure` (`__title`, `__sub`, `__note`) in `asx-figures` | A figure with the finding as its title. |
| `asx-bars` > `li` (`asx-bars__label`, `__track`, `__fill` with `style="--asx-v:60%"`, `__value`) | Label, bar and value on one line. A dashed `asx-bars__mark` row shows a limit. |
| `asx-share` > `asx-share__seg` (`is-s1`, `is-s2`, `is-s3`, `is-other`, `style="--asx-n:86.8"`) with `asx-key` | One share bar of at most three series and "other", named in the key under it. |
| `asx-kv` (`dl` with `dt` and `dd`) | Key and value list with plain-word labels. |
| `asx-choice` (`data-asx-choice`, `data-asx-title`, two buttons with `data-asx-pick`) and `asx-choicebar` (`data-asx-choice-count`, a button with `data-asx-copy-choices`) | A two-way choice. The bar counts the choices and copies one line per choice. Choices stay in this browser, and the page works when storage is blocked. |
| `asx-flow` | The overview diagram: numbered steps in a row. The step that waits for the person is `li.is-you`. |
| `asx-notes` | The notes box. Notes stay in this browser until the person copies them. |
| `asx-archive` | The last line of a status-first page. |
| `asx-doc`, `asx-doc__title`, `asx-doc__body`, `asx-doc__section`, `asx-outline` | The documentation frame: a 960 px content column with an "On this page" rail that moves under the title at 768 px or below. |
| `asx-radiolist` with `asx-radio`, `asx-records` > `asx-record`, `asx-dot`, `asx-codeblock`, `asx-shot` | Parts of the documentation frame: a choice group, plain rows, a status dot, a code block, a picture with a caption. |

The templates show each part with invented data. Copy the markup from them.

## Review page

You write the question, the pictures, why, what happens after a yes, a limit and the recommendation. `layouts/decide.js` adds the rest:

| The reader gets | From |
|---|---|
| Approve, Comment (opens a text field), Reject (saved at once, then an optional reason) | `article.asx-dec` with `data-asx-id` |
| A list at the side with the state of each decision, "Next open decision" and the progress; on a phone a bar at the top | the same articles, short names from `data-asx-short` |
| Before and after side by side; a click makes them large, the arrow keys change sides | `asx-compare` > `asx-compare__set` > `figure.is-before` and `figure.is-after`; a second set (`data-asx-set="Phone"`) adds a switch |
| Answered decisions folded to one line, with "Open again" | |
| Small choices already made, with "Approve all" | `section.asx-small` |
| One more switch per answer | `data-asx-extra` on `main` or on one article |
| Filters (all, open, answered) | more than ten decisions, or `data-asx-filters` |
| One button that copies all answers and notes as text | `data-asx-send-to` names where they go |

How the states look:

| State | Number in the circle | Words | Button |
|---|---|---|---|
| Open | amber with a dark edge; a small choice has a plain ring | Needs your answer | Approve in the accent colour, Comment and Reject white with a dark edge |
| Approved | dark green | ✓ Approved, green and bold | dark green with ✓ |
| Rejected | black | ✕ Rejected, black and bold | black with ✕, never a tick |
| Commented | tinted with a black ring | Commented | tinted with a black edge while the text field is open |

The number never disappears. All three buttons have one size, so nothing moves when one is pressed. `test/layouts.test.mjs` checks this, and that a circle stands out from its ground by at least 3:1.

Answers stay in the browser under the page name and version (`data-asx-page`, `data-asx-version`). A new version starts empty, so give every new version of a page a new `data-asx-version`. When the browser blocks storage, the page works and says that it keeps nothing. The page sends nothing and starts nothing.

The accent colour is only for what can be pressed, the strong amber only for an open decision, green only for approved or done. Rejected is black and commented is tinted, each with its word, because red means a real error.

The build fails without a page name and version, one `h1`, the answer, what to check first with the minutes, and per decision an id, a question, a recommendation and what happens after a yes. It also fails when a comparison has only one side or a picture has no size or text. It warns about an answer over 40 words, a path inside a decision, a decision with no pictures unless it says `data-asx-visual="none"`, and a decision that names another page, a file or a film to watch without a link to it, unless it says `data-asx-where="here"`. Every page also warns about a local link (`file://` or relative) whose file is missing, or whose `#name` the target page does not hold. Web addresses are not checked.

A page that collects fixes per item, for example one comment per film, writes `data-asx-comment="<label>"` on `<main>` or on one card. Each card then shows its comment field open from the start, with that label. Typing is kept as a draft; "Save comment" makes it the answer.

The answer bar floats at the lower edge of the screen while its card is still longer than the screen. Then it shows only the three buttons, on the right, so it hides little. At its own place it shows the recommendation again. The comment field sits under the bar, in the card, and never floats.

A card that holds a video puts the answers and the comment field beside the video when the card is wide enough (44rem), and under it on a phone. The bar never covers the video, and a video is at most three quarters of the screen high. A card without a video looks as before.

For two brands on one page, with a switch, add `--second-theme <theme file>` and `--labels "<First>,<Second>"` to the build command.

## Scene review page

One reel or film per page, one card per scene, in its own order. Start from `templates/scene-review-page.html`, or make the body from the film's own files with a small script that only reads them.

| You write, per scene | Markup |
|---|---|
| The card | `article.asx-dec.asx-scene` with `data-asx-id` (S1), `data-asx-scene` (its number), `data-asx-short` (its name in the strip), `data-asx-time` ("0:00.0 to 0:11.6") |
| Its name | `h2.asx-dec__q` |
| The player | a `figure` with one `video` of the whole film: `data-asx-start` and `data-asx-end` in seconds, a still as `poster`, `width`, `height`, `preload="none"` |
| The scene sheet | `dl.asx-scene__sheet`, one `div` per part with `data-asx-field`: `still`, `script`, `voice`, `captions`, `motion`, `sound`, `length`. Write "none" when a scene has none |

The reader gets a strip of the scenes at the top (still, number, name, state), a player that plays only its scene, Approve, Comment and Reject beside it with the comment field open, and one button that copies every scene in order under its number. No recommendation is asked for: the person decides per scene.

For a new version of the same film:

| You write | The reader gets |
|---|---|
| `data-asx-was="approve"` (or `comment`, `reject`) and `data-asx-was-note="approved on version 1 as scene 2"` on a scene that did not change | The card starts with that answer and says where it comes from. A press on the answer takes it back. Use it only when words, timing and picture are the same: check that first |
| `data-asx-new="New scene"` on a scene the earlier version did not have | That word on the card, in the strip and in the copied text |

The build fails a scene without a name, a player with a start before its end, a still, a width and height, or any of the seven parts. It also fails a carried answer that is not approve, comment or reject, or that does not say where it comes from.

## Report page

The first screens alone tell the story: the answer, the decisions, the ranked findings. Everything else is closed behind one line that already tells its result. The template explains each part in its first comment.

| Part | Markup |
|---|---|
| Top | `header.asx-top`: what it is, `h1`, the answer (40 words), what to do, what to read first with the minutes, a limit; at most two figures |
| Finding | `article.asx-find`: its weight, what you saw, one proof (a picture, a quote or a number), how sure you are, and the first step |
| Weight | `is-now` fix soon, `is-you` needs the reader's yes, no extra class plan, `is-watch` watch |
| Details | `details.asx-part`, closed, with the result in its title line |
| Words and codes | `a.asx-word` and `a.asx-code` open the closed lists at the end |

On paper every closed part is open and no button shows. The build fails without a ranked finding, with a finding that has no weight or no first step, with findings after the details, and with a link that has no target.

## Limits

- The look in a browser is not proved by the build. Someone has to open the page at phone and desktop width, in light and dark.
- Not covered by any test here: a keyboard, a screen reader, a second browser.
- The brand font shows only where its font files are installed. Otherwise the system font shows.
