# Contrast rules

The numbers come from the W3C Web Content Accessibility Guidelines 2.2 (https://www.w3.org/TR/WCAG22/), success criteria 1.4.3 (text) and 1.4.11 (non-text). Recheck the page before relying on a number.

## Contents

- The bars
- Which pair to check
- Fill against track, and outlines
- Both themes and every surface
- How `tokens` derives colours
- Commands
- What is not measured

## The bars

| What | Needs | Why |
|---|---|---|
| Text, and text on a soft fill | 4.5:1 | WCAG 1.4.3, level AA |
| Large text (at least 24 CSS px, or 18.66 CSS px bold) | 3:1 | WCAG 1.4.3, level AA |
| Marks that carry meaning: control borders, focus rings, icons, bar and chart fills | 3:1 against the colours next to them | WCAG 1.4.11, level AA |
| Fill against the empty track it fills | 3:1 (this skill's rule) | the pair that carries the meaning |

The ratio is compared unrounded and printed rounded down, so a printed 4.49 never hides a failure. A colour that is only decoration (a hairline between rows) has no bar, but then it must not carry information.

## Which pair to check

Check the pair that carries the meaning, not the pair that is easy to measure. A progress bar says "this much is done" by filled against empty, so the filled-against-empty ratio is the one to protect. Raising the empty track to 3:1 against the page ground once cut filled-against-empty roughly in half and weakened a warning stripe and a diff marker: the number written beside the bar made the change look harmless, and the information got worse.

Before any change to a token, list every pair that token takes part in, compute each before and after, and keep every pair at its bar.

## Fill against track, and outlines

- Keep the empty track light so that every fill stays at least 3:1 against it.
- When the boundary of the empty part must also reach 3:1 against the ground, draw it with a one-pixel outline in the control-border colour on the empty part only. Do not darken the track.
- Colour is never the only signal: a bar has the number or the word beside it.

## Both themes and every surface

- Light and dark each have their own palette, derived and checked on its own. A dark theme is not an inversion.
- Every text, mark and fill is checked against each surface it can sit on: the page ground, the surface (cards), and the third, sunken surface (hovered rows, quiet boxes). A status word is also checked on its own soft fill.
- Status colours carry a word. Red is for a real blocker only.
- Chart series come from the brand palette: the first series is the action tint, the second is the brand's second colour, or, when there is none, the main colour at another lightness (a hue the brand does not have is never invented), and the third comes from the neutral. A fourth part is an outlined "other", never a new colour.
- Neighbouring series (1 and 2, 2 and 3) should be 3:1 apart. Inside the band that is 3:1 against the surfaces this is usually out of reach for three series, so the derivation moves only lightness (a pair under 1.3:1 is always moved), and when it still falls short it keeps the colours, sets `needsLabels: true` in `tokens.json` and warns. Then every series must carry a text label or a key entry (checklist row K1). A near-identical pair never passes silently: `contrast-pairs` reports it as a finding unless `needsLabels` is true, and then as a note.
- Series stay at least 1.5:1 away from the ink colour. An action colour that is nearly the ink colour (a black brand) gets a warning: underline links and mark selection by more than colour.

## How `tokens` derives colours

1. The neutral ramp (ground, surface, sunken, ink, muted, line, track) comes from the hue of the neutral colour, or of the main colour when there is none, with low saturation.
2. The action tint is the main brand colour. When it already passes, it is kept exactly. When it does not, only its lightness moves (darker in light, lighter in dark), in steps of half a percent, until every pair it takes part in passes with a margin of 0.02. The change is reported.
3. Status colours have a fixed hue per meaning (amber, violet, teal, grey, green, red) so a status keeps its meaning across brands. Saturation follows the brand. Lightness is fitted against ground, surface, sunken, soft fill and track.
4. Series colours are fitted the same way against the three surfaces, the track and the ink, then separated from their neighbour as described above. `tokens.json` records where each came from (`seriesFrom`, `neutralFrom`).
5. Every pair is then computed again by `contrast-pairs` logic. If one still fails, nothing is written.

## Commands

- `node inspire.mjs contrast <foreground> <background>` prints the ratio and which bars it meets. Add `--need 4.5` (or `3`) to exit 3 when it falls short.
- `node inspire.mjs contrast-pairs tokens.json` lists the findings, exit 3 when there is one. `--all` lists every pair.
- `node inspire.mjs tokens design-brief.json --out tokens.json` derives the tokens.
- A tokens file follows a strict grammar, checked by `contrast-pairs`, `checklist --tokens` and the page generator before anything is built: known keys only; colours exactly `#RRGGBB`; lengths a number with up to 3 decimals (type in rem, space and radius in px) or text such as `0.875rem`, `12px`, `1.5em`, or `0`; a font list of generic families and quoted names of letters, digits, spaces and hyphens; no markup, braces, semicolons, comment openers, backslashes, at-signs, `url(`, `expression(` or control characters. `tokens` checks its own output against the same grammar and writes nothing when a brief gives a value outside it (for example a brand name with `<`).
- `node inspire.mjs pack-check <skill-folder>` lists files that must not ship (see `references/editions.md`).
- When the public helper `contrast.mjs` of a `design-check` skill is installed beside this skill (in a folder named `design-check` next to this one), run it on a few key pairs too and confirm that it prints the same ratios. The script here carries its own function, so it works without it.

## What is not measured

Contrast is computed from token values only. Text over a photo, a gradient, a translucent layer or a blend is not covered: say so in the hand-over. A look in a real browser is still owed.
