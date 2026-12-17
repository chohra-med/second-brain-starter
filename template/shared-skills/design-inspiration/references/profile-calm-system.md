# Profile: calm system style (clarity, deference, depth)

An inspiration profile is a set of rules a generator applies with the person's own tokens. This one comes from the platform-guideline kind of design: content first, the interface steps back, layers show order. It names no colour, font, logo or mark of anyone. The profile name is ours.

## Contents

- How to read a rule
- Source tags
- A note on the name
- Rules C1 to C14
- Notes for the reader

## How to read a rule

Each row has five fields: the rule, why it helps, how to check it on a page (measurable), and the source. `inspire.mjs checklist` reads this file by rule id, so keep the five columns and do not write a pipe character inside a cell.

## Source tags

| Tag | Publisher and page | Address | Kind |
|---|---|---|---|
| HIG-x | Apple Human Interface Guidelines, page x (layout, typography, accessibility, color, dark-mode, materials, sheets, design-principles) | https://developer.apple.com/design/human-interface-guidelines/ (page name plus .md) | primary |
| WCAG | W3C Web Content Accessibility Guidelines 2.2 | https://www.w3.org/TR/WCAG22/ | primary |
| own | Our own judgement. No source states it. Do not present it as a vendor rule. The number may be changed by the person. | none | own |

Units: Apple writes points. On the web one CSS px is the closest match, so a rule says "44 pt (about 44 CSS px)" where the number is Apple's.

## A note on the name

Apple's design principles page lists purpose, agency, responsibility, familiarity, flexibility, simplicity, craft and delight. "Clarity, deference, depth" is the older, widely quoted wording. Use it only as a plain description of the feel, never as a claim about what the vendor states today. The rules below follow the current pages where they exist.

## Rules

| ID | Rule | Why it helps | How to check | Source |
|---|---|---|---|---|
| C1 | Hierarchy comes from type size, weight and colour, not from boxes. At most five text levels (large title, title, body, secondary, caption). Body weight is regular or above; avoid light weights. | Scanning is fast when levels differ clearly, and a page without boxes is calmer. | List computed font sizes: at most five distinct sizes in use; no `font-weight` below 400; for any bordered or filled element the chain ground, surface, control is not exceeded (two surface levels). | HIG-typography (hierarchy by weight, size, colour; avoid light weights); own |
| C2 | Generous spacing on one fixed step scale (for example 4, 8, 12, 16, 24, 32 px). Related things sit closer than unrelated things. Side margin at least 16 px on a phone. | Space groups things without lines; one scale gives rhythm. | Every margin, padding and gap computes to a value in the scale; the gap inside a group is smaller than the gap between groups; phone side margin is at least 16 px. | HIG-layout (group with negative space, alignment); own |
| C3 | Limited colour: neutral ground, ink and secondary ink, plus one tint that means "you can act on this" (and "selected"). A colour never carries two meanings. Status colours are separate and always carry a word. | One action colour tells the eye where to press; reuse blurs meaning. | Count distinct hue families in the tokens (neutrals plus one action tint plus the status set); the action tint appears only on controls and the selected state; every status has a word. | HIG-color (do not give one colour two meanings; colour sparingly on primary actions); own |
| C4 | Grouped lists with inset rows: a titled group holds rows with a leading label, a trailing value or chevron, and hairline separators that start at the text edge, not at the group edge. One group is one surface on the ground. | Familiar settings-style lists read quickly and need no boxes per row. | Each list group has one heading, rows of equal height, separators inset to the text start, and no row has its own border or fill. | own (the vendor's lists page was not read) |
| C5 | Large titles that collapse: a page opens with a large title; when the content scrolls, the title shrinks into a slim bar that stays at the top. | The page says where you are at first, then gives room back to content. | At scroll 0 the title is at least 28 CSS px and in flow; after scrolling 80 px the bar is at most 56 px tall and shows the title; the title is one element, not two. | own (the vendor's navigation bar page was not read) |
| C6 | Segmented control for a small choice between views of the same content (two to four options), one always selected. Not used for actions. | One-tap switching without leaving the page; the state is always visible. | The control is a group of buttons with `aria-pressed` or tabs with `aria-selected`; exactly one is selected at all times; two to four segments; labels of one or two words. | own (the vendor's definition was seen only in a search summary) |
| C7 | Sheets instead of full-page jumps for a scoped task tied to the current screen: the sheet keeps the parent visible behind (dimmed or beside), has a Close and a Done or Save, shows one sheet at a time, and can be dismissed with Esc, a swipe down on a phone, or a tap outside. | The person does not lose their place. | Open a sheet: the parent is still rendered; there is a Close button; opening a second sheet closes the first; Esc and an outside click dismiss; focus returns to the opener. | HIG-sheets (primary); own |
| C8 | Translucent or elevated layers are used sparingly: only for the layer that floats above content (the top bar, a sheet), never for content itself. At most one translucent layer on screen at a time. Text on it still meets contrast with the busiest content behind it. With reduced transparency or increased contrast the layer becomes opaque. | Depth shows order; overuse hurts reading. | Count elements with `backdrop-filter` or an alpha fill (at most 1 in view); none is a content card; computed contrast of text on the layer is at least 4.5:1 over the worst background; `prefers-reduced-transparency` or `prefers-contrast: more` removes the blur. | HIG-materials (primary); HIG-accessibility; own for the number |
| C9 | Touch targets: controls are at least 44 pt (about 44 CSS px) on touch screens, with about 12 pt of space around a bordered control and about 24 pt around a bare icon. The floor is 24 CSS px. | Fewer wrong taps; the platform's own comfortable size. | Measure controls at 390 px: at least 44 by 44; spacing as stated; none below 24 by 24. | HIG-accessibility (default 44 pt, minimum 28 pt on iPhone; padding 12 and 24 pt); WCAG 2.5.8 and 2.5.5 |
| C10 | Type scales with the person's setting: sizes in rem (relative), the layout survives text at 200 percent without clipping or sideways page scroll, and stacked items replace side-by-side ones when space runs out. | People who need larger text can use the page. | Set the browser text size to 200 percent (or root font-size 32 px): no clipped text, no horizontal page scroll, important items still near the top; all font sizes are `rem` or `em`. | HIG-accessibility (offer at least 200 percent); HIG-layout (be prepared for text-size changes); WCAG 1.4.4 |
| C11 | Reduced motion is honoured: with the setting on, zoom, slide and blur transitions become fades or nothing; no autoplay, no looping animation. | Motion can cause dizziness; the setting is the person's choice. | With `prefers-reduced-motion: reduce`: no `transform` transitions, no running animations; the page works unchanged. | HIG-accessibility; own |
| C12 | Dark mode is a first-class theme that follows the device setting by default, with separate dark values for every colour (not an inversion), and still meets contrast. A manual override on a web page is allowed. Elevated layers are slightly lighter than the ground in dark. | Many people read in dark by default; layers keep their order. | Both themes pass the contrast check at 4.5:1 for text and 3:1 for controls; the dark token set is complete; with `prefers-color-scheme: dark` and no stored choice the page renders dark. | HIG-dark-mode (4.5:1 minimum, aim for 7:1 for small text; elevated backgrounds; separate palette); HIG-color; own |
| C13 | The font stack is a system stack named generically: the system UI face, then a plain sans fallback; one family only; no web font download. The person's brand font may come first by name when it is installed. Weights regular to bold. | Looks native on every device and loads instantly, with no request. | Computed `font-family` is a list that starts with a system-UI keyword (or the brand font name) and ends with a generic family; the page requests no font file. | HIG-typography (system fonts, minimise typefaces); own for the stack wording |
| C14 | Progressive disclosure and one main action: each screen has one primary action, secondary choices sit behind a menu or a disclosure, and detail opens on request. | Fewer choices up front make the next step obvious. | Count primary-styled buttons per view (at most 1); every long detail block sits behind a disclosure or sheet. | HIG-layout (progressive disclosure); HIG-design-principles (simplicity); own |

## Notes for the reader

- The platform's system typeface and symbols are licensed for its own platforms. Do not ship them on a web page.
- The 44 px size is platform guidance and WCAG 2.5.5 (level AAA). Name it so, never as level AA.
- Offer a theme switch on a web page with "follow the device" as the default, even though the vendor advises against an app-specific switch inside its own apps.
- Not read from a vendor page: large titles (navigation bars), segmented controls, lists and tables, and motion. Those rows say "own". Link the vendor's page, do not quote it.
- Re-read a source page before relying on one of its numbers; pages change.
- Layout (page frame, widths, gaps, type sizes, control sizes, breakpoints) comes from the page frames, not from this profile (`references/frames.md`). This profile owns interaction style only. Where a number below differs from a frame (for example 44 pt touch targets against a 32 px control), the frame sets the drawn size and this rule sets the touch size.
