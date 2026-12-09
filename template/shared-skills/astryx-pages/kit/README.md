# Astryx page kit

Plain HTML and CSS with Astryx-style token names and page structure. No React, no package, no network. A theme file holds every colour. One stylesheet of components reads only that theme. A builder joins theme, components, script and a page body into one HTML file that opens from disk.

The procedure and the rules are in `../SKILL.md`. What the kit borrows from the Astryx design system is in `NOTICE.md`.

## Files

| File | Purpose |
|---|---|
| `build-page.mjs` | Joins a theme, the components, the script and a page body into one HTML file, and checks the result. The same inputs give the same bytes. |
| `asx-components.css` | The components. Only `var(--...)` tokens, no colour value. Every class starts with `asx-`. |
| `asx-page.js` | One small script: copy buttons, tabs, the native dialog, the notes box, two-way choices with "Copy my decisions", stacked tables, the outline marker. No network. |
| `theme-sample.css` | The neutral sample theme (greys and one blue), light and dark. Used when the person has no theme of their own. |
| `sample-Brand.md` | The neutral sample brand file the sample theme was made from. It shows the brand file format. It is not a real brand. |
| `templates/status-first-page.html` | The default for a page reviewed over several rounds. |
| `templates/archive-page.html` | The history of one status-first page: finished work, newest round first. |
| `templates/communication-page.html` | A one-time decision and status page. |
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

## Limits

- The look in a browser is not proved by the build. Someone has to open the page at phone and desktop width, in light and dark.
- Not covered by any test here: a keyboard, a screen reader, a second browser.
- The brand font shows only where its font files are installed. Otherwise the system font shows.
