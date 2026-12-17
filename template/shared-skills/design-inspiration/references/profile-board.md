# Profile: board style (cards in columns)

An inspiration profile is a set of rules a generator applies with the person's own tokens. This one comes from the card-board interaction pattern. It names no colour, font, logo or mark of anyone. The profile name is ours.

## Contents

- How to read a rule
- Source tags
- Rules B1 to B18
- Notes for the reader

## How to read a rule

Each row has five fields: the rule, why it helps, how to check it on a page (measurable), and the source. `inspire.mjs checklist` reads this file by rule id, so keep the five columns and do not write a pipe character inside a cell.

## Source tags

| Tag | Publisher and page | Address | Kind |
|---|---|---|---|
| HIG-x | Apple Human Interface Guidelines, page x (layout, typography, accessibility, color, dark-mode, materials, sheets, design-principles) | https://developer.apple.com/design/human-interface-guidelines/ (page name plus .md) | primary |
| ADS-dnd | Atlassian Design System, Pragmatic drag and drop, accessibility guidelines | https://atlassian.design/components/pragmatic-drag-and-drop/accessibility-guidelines/ | primary |
| TR-sc | Atlassian support, Keyboard shortcuts in Trello | https://support.atlassian.com/trello/docs/keyboard-shortcuts-in-trello/ | primary |
| ECP | Pattern: KANBAN, ECP group, University of Seville | https://grupo.us.es/ecplab/en/kanban/ | secondary (describes the pattern; author not stated) |
| WCAG | W3C Web Content Accessibility Guidelines 2.2 | https://www.w3.org/TR/WCAG22/ | primary |
| own | Our own judgement. No source states it. Do not present it as a vendor rule. The number may be changed by the person. | none | own |

Units: Apple writes points. On the web one CSS px is the closest match, so a rule says "44 pt (about 44 CSS px)" where the number is Apple's.

## Rules

| ID | Rule | Why it helps | How to check | Source |
|---|---|---|---|---|
| B1 | Columns are states. Each column means one state of the work, named in a word the person uses (for example "To do", "Doing", "Done"). A card sits in exactly one column. Position is the status. | The eye reads progress left to right without a legend. | Every column head holds a state word; no card id appears in two columns; every status colour in use has its word beside it. | ECP; own |
| B2 | The card is the unit. One card is one piece of work. The whole card surface opens its detail (one real button), with links and menus beside it, never inside it. | A big target is easy to hit; no nested interactive parts that break keyboard use. | Count cards with no open target (expect 0); no link or button is nested inside the open button. | own |
| B3 | At rest a card shows only: title, state, one line of what is happening, and at most two small marks (due, owner, count). Everything else is in the opened detail. | A board is scanned, not read. | At 1440 px no card shows more than about six lines of text and no card has more than two marks beyond title and status line. | own; HIG-layout (progressive disclosure) |
| B4 | Card density is one setting with three steps (roomy, balanced, compact) that changes spacing and line count together, never font below 12 px. Default is balanced. | People differ on how much they want to see; one control avoids a dozen small tweaks. | Switch the three steps: card height changes, no text is clipped, the smallest text is 12 px (0.75 rem) or more. | own; HIG-typography (minimum sizes) |
| B5 | Labels are limited: at most two labels at rest on a card, at most six distinct label kinds on a board. A label always shows a word; colour is only a second signal. A label colour never reuses a status colour. | Many colour chips turn into noise, and colour alone fails colour-blind readers. | Count labels per card (at most 2) and kinds per board (at most 6); remove colour in a screenshot and confirm every label is still readable by its word; no label uses a status colour. | HIG-color and HIG-accessibility (not colour alone, one meaning per colour); own for the numbers |
| B6 | Moving a card by pointer: lift on press, show a placeholder where it will land, highlight the target column, drop commits, Esc cancels and returns it. | The person sees the result before committing and can back out. | With a pointer: the lifted card looks different, a landing marker appears, Esc returns the card to its origin. | own |
| B7 | Every drag has a non-drag way to the same result: a visible "Move" menu on each card (outcomes such as "to Doing", "to top") that also works by keyboard. Keep the drag handle too. Do not make arrow keys the only keyboard path. | Drag fails for keyboard, screen reader, switch and shaky-hand users. | Tab to a card's Move control, open it with Enter, choose a target, the card moves; the control's accessible name contains the card title; no function exists only by drag. | ADS-dnd (primary); HIG-accessibility (alternatives to gestures); TR-sc for the shortcut keys that exist (the move keys were not confirmed on the page) |
| B8 | After a move, announce it in a polite live region: the card's name, its old place and its new place. | A screen reader user gets the outcome without seeing it. | The page has one visually hidden live region (`aria-live="polite"`); after a move its text names the item, the old column and the new column. | ADS-dnd |
| B9 | After a move or a close, focus returns to the control that started it, or to the card if that control is gone. | Keyboard users keep their place. | Move a card by keyboard: `document.activeElement` is the trigger or the card; close the detail with Esc: focus is on the opener. | ADS-dnd; own |
| B10 | The add affordance is always visible at the foot of each column ("Add a card"), opens an inline composer in place (Enter saves, Esc cancels), and keeps the composer open for the next card until Esc. | Adding is the most common action; it must never need a menu or a page change. | Each column shows its add control without scrolling the column; Enter adds and keeps focus in the field; Esc closes with nothing saved. | TR-sc (a "new card below this one" shortcut exists); own |
| B11 | Column counts and limits: the count of cards sits in the column head. A column may have a limit shown as "3 of 5". At the limit the head says "At limit" in words, in ink, not in an alarm colour. A limit warns, it does not block. | Shows where work piles up; blocking would stop the person from fixing it. | Each column head has a number; a column with a limit shows "n of m"; the "At limit" state has its word and no red; adding past the limit still works. | ECP (maximum tasks per phase); own (red only for a real blocker) |
| B12 | An empty column says so in one plain sentence and keeps its head and its add control. A column emptied by a filter says "No card here matches the filter." | The person learns whether nothing exists or nothing matches. | Empty a column and filter a column: both show different sentences; the head is still present. | own |
| B13 | Scrolling: each column scrolls vertically inside a capped height with its head fixed; the board row scrolls horizontally in its own box; the page body never scrolls sideways. | Long columns do not push other columns out of sight; the page stays still. | At 400 px and 1440 px: `document.documentElement.scrollWidth` equals the window width; a column with 40 cards scrolls on its own while its head stays visible; the board row scrolls sideways with the keyboard (focusable). | TR-sc (Shift plus scroll moves a board sideways); own |
| B14 | Quick filters sit in one slim row above the board: a search box, one chip per state or label, "n of m shown" while filtering, and one Clear button. Filters are not remembered between visits. | Narrowing a board must be one step and must always be visible and reversible. | Press each chip and type in search: cards change; the count text appears; Clear restores all; reload shows no active filter. | TR-sc (filter and clear shortcuts exist); own |
| B15 | Card detail opens as an overlay panel that keeps the board in place and usable (right-edge panel on wide screens); it closes with Esc and a Close button, and the Back control closes it. | The person keeps context while reading detail. | At 1280 px the board is still visible beside the panel; Esc closes it; Back closes it without leaving the page. | HIG-sheets (a scoped task related to the current context); own |
| B16 | On a phone the board shows one column at a time with a peek of the next, snapping into place, and a column switcher (chips with counts) above it. | Horizontal paging suits thumbs; the peek tells there is more. | At 390 px one column fills 80 to 90 percent of the width; the next column's edge is visible; scrolling snaps to a column start; no sideways page scroll. | own |
| B17 | Motion is short and meaningful: lift, drop and panel open take 200 ms or less; nothing moves on its own; with reduced motion the movement is replaced by a fade or nothing. | Motion explains a change; too much slows a frequent task. | Measure the longest transition (at most 0.2 s); with `prefers-reduced-motion: reduce` computed transitions and animations are none or opacity only. | HIG-accessibility (Reduce Motion: replace movement with fades); own |
| B18 | Touch: the Move control, the drag handle and the add control are at least 44 pt (about 44 CSS px) on a touch screen, and never below 24 CSS px anywhere. | Small targets cause wrong taps. | Measure each control's box at 390 px: at least 44 by 44 CSS px (comfortable) and at least 24 by 24 (WCAG 2.5.8 level AA floor). | HIG-accessibility (default 44 pt, minimum 28 pt on iPhone); WCAG 2.5.8 and 2.5.5 |

## Notes for the reader

- Rules marked only "own" or ECP rest on a pattern description, not on a vendor rule. Do not quote them as the vendor's.
- The 44 px size is platform guidance and WCAG 2.5.5 (level AAA). Name it so, never as level AA.
- Not verified against a vendor page: the keyboard keys that move a card between lists, any vendor figure for card density, label limits, column width, work-in-progress limits, empty-column wording and phone layout. Those rows are marked pattern or own on purpose.
- Re-read a source page before relying on one of its numbers; pages change.
- Colour labels for user data are deliberately left out of this profile: colour keeps its status meaning (rule B5).
- Layout (page frame, widths, gaps, type sizes, control sizes, breakpoints) comes from the page frames, not from this profile (`references/frames.md`). This profile owns interaction style only. Where a number below differs from a frame (for example 44 pt touch targets against a 32 px control), the frame sets the drawn size and this rule sets the touch size.
