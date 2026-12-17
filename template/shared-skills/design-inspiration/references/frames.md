# Page frames: the structure of a generated page

The page generator (detailed edition) builds every page on one of three frames. The frames, the layout numbers, the type and spacing scales, the control sizes and the component shapes come from a published design system, not from this skill. The person's brand (colours, font name, radius mood) and the interaction style they chose stay theirs. This file says which frame to choose, what each frame holds, and which numbers are the skill's own. It is the only reference file that names the source; the other reference files, the generator, the template and the examples say "the frames".

Both editions carry this file. The basic edition has no page generator, so there the frames are the layout rules to follow when the person builds the page with their own project tools. Words such as `frame`, `rail`, `stats`, `bars`, `board`, `banner`, `table` and `kv` name items of the generator's data file (detailed edition) and are only labels in a basic copy.

## Contents

- Where the numbers come from
- Choose the frame
- The three frames
- Layout numbers shared by every frame
- Component shapes
- What is the person's, and what is the skill's own choice
- Where the source is silent or conflicting

## Where the numbers come from

| Tag | Page | Address | Kind |
|---|---|---|---|
| DS-layout | Layout guide: regions, widths, breakpoints, density | https://astryx.atmeta.com/docs/layout | primary |
| DS-type | Typography, spacing, shape, colour and motion pages | https://astryx.atmeta.com/docs/typography | primary |
| DS-tpl | Page templates: dashboard-alert-rail, dashboard-progress, dashboard-scorecard, documentation-technical (the source file of each template) | https://github.com/meta/astryx/tree/main/packages/cli/assets/templates/pages | primary |
| DS-comp | Component notes for Banner, StatusDot, List, Table, MetadataList, Card, Section, RadioList. The component pages on the site did not return their text when read; the notes come from the component documentation files in the repository | https://github.com/meta/astryx/tree/main/packages/core/src | primary |
| own | Our own judgement. No source states it. | none | own |

The source calls itself beta. A page was read through a summarising tool, so a number may hold a slip. Before relying on a number, ask the person for a yes to re-read the page at its exact address, then re-read it and check its current version. Without that yes, mark the number NOT CHECKED.

Never write the design system's name into a generated page. The page carries the person's brand only.

## Choose the frame

The frame is the `frame` field of `page.json` in the detailed edition (see `page-data-schema.md`, detailed edition); in the basic edition it is the layout you build. This table is the only place the mapping is written. Pick the frame from the answer to interview question 2 (the brief's `purpose`), and say why when the person asks. The mapping is the skill's own choice.

| Purpose | Frame | Modelled on | Why |
|---|---|---|---|
| `monitor` (see what is happening now) | `dashboard` | the service-monitoring and executive-summary dashboards (DS-tpl) | header with a status line, tile grid, charts, and a side panel for what needs a look |
| `decide`, `report` (what needs me, progress for others) | `status` | the project-status dashboard (DS-tpl) | full-width sections divided by a line, a summary, then rows and tables |
| `lookup` (things to read) | `document` | the technical documentation page (DS-tpl) | one reading column, a title block and an outline beside it |

A page with no `frame` uses `status`.

## The three frames

All three share a header (title, an optional "updated" line, the theme button), the answer as lead text, and sections that each start with a level-2 heading and an optional one-line hint.

**dashboard** (DS-tpl alert rail and scorecard)
- Header with a line under it, 24 px padding. Content up to 1440 px wide, 24 px padding, 40 px between blocks, 24 px inside a block.
- A side panel 400 px wide, a line at its start, only above 1024 px. A section with `"rail": true` goes there. At 1024 px or below the same sections move into the main column, after the answer.
- Tiles: a grid with a 232 px minimum (the source says 240; see the own choices), at most four columns, 12 px gap. Four tiles fit in a row in the 992 px main column of a 1440 px page.
- Charts: one chart (a `bars` item) per card, in a grid with a 320 px minimum and at most two columns.

**status** (DS-tpl project status)
- Header as above. Each section spans the full width and ends with a line; its inner column is capped at 1440 px (the width the template gives); 24 px padding. Rows, charts, key and value lists and banners are capped at 960 px inside that column (own choice); tiles, boards and tables use the full inner column.
- No side panel. Records are rows; a table has columns on a wide screen and becomes a list at 768 px or below.

**document** (DS-tpl technical documentation)
- No header line. The title is large (1.75 times the level-1 size). Content column 960 px, 32 px padding, 32 px between sections, each section starts with a line.
- "On this page" outline, only when the page has more than one section: sticky at 24 px from the top, only above 768 px; at 768 px or below it moves above the answer as a row of links.

## Layout numbers shared by every frame

| Thing | Value | Source |
|---|---|---|
| Spacing | steps of 4 px: 4, 8, 12, 16, 20, 24, 32, 40; gaps tight (4 to 8) inside a group, wide (24 to 40) between groups | DS-type, DS-layout |
| Type | supporting 12 px, body 14, large and level-3 heading 17, level-2 heading 20, level-1 heading 24; weights 400, 500, 600; line heights snap to 4 px (20, 24, 28, 32) | DS-type |
| Secondary text | body copy ranks by weight and the secondary colour, not by a smaller size: hints, row notes and tile notes are 14 px in the secondary colour; only the "updated" line and table column names are 12 px | DS-layout |
| Rows | records are rows with a line between them, not one card each; row height about 36 px at balanced density | DS-layout, DS-comp |
| Radius | small (inside a container), medium (controls), large (cards, panels); the values follow the person's mood | DS-type; own for the values |
| Controls | height 32 px; 44 px high on a touch screen; at least 24 by 24 px anywhere | DS-type, DS-layout |
| Focus ring | 2 px solid in the action colour, 3 px offset | DS-type |
| Cards | tiles, one chart each (dashboard only) and board cards; never a page region and never a record | DS-layout |
| Breakpoints | side panel folds at 1024 px, tables and the outline at 768 px; written in `rem` so large text folds earlier | DS-layout; own for `rem` |
| Text width | text blocks are capped at 640 px, the width the source names for text and form pages. That is about 90 characters of body text, so the 40 to 60 character line length the source also names is not met | DS-layout |

## Component shapes

| Shape | Rule |
|---|---|
| Banner (`banner` item) | one per message, never several of one status; status info, warning, error or success; the status mark and word are drawn by the page, the title does not repeat the word; error only for a real blocker, and the same item is not also shown as a row |
| Tiles (`stats`) | label, value, note; the value never wraps; in a phone-width column two tiles per row, one when a value is long (own choice; the source grid gives one column) |
| Status rows (`status`) | a mark and its word in one column, the label and the note in the next; the word is ink, the mark carries the hue; Done is a neutral filled dot |
| Table (`table`) | 2 to 6 columns; its `title` is the table's accessible name and is not shown; at 768 px or below each row is a block, the first cell is the title and each other cell shows its column name above it |
| Key and value (`kv`) | label column 96 to 160 px, one column of label above value on a phone |
| Chart rows (`bars`) | label, bar and value in three aligned columns; the three series colours only; "other" is outlined |
| Board (`board`) | columns are states; cards stay cards because the person chose the board style; columns wrap to rows where four do not fit, and scroll sideways only on a phone |

A decision the person must make is a group of radio options with a visible legend, two to seven options, and the recommended one marked "(recommended)" in its label. The source says to pre-select a sensible default unless the choice is optional. This skill's own choice is to pre-select nothing when the person must choose, so the person chooses actively. The generator (detailed edition) has no such item yet; a hand-built page follows this shape.

A block of code is a monospace block with a title and a copy button. The source has a code block component with these options; the generator (detailed edition) has no such item.

## What is the person's, and what is the skill's own choice

The person's: the brand colours and their derived tokens, the font name, the radius mood, the density (it changes row and control spacing only, never the type), the light and dark choice, and the inspiration profile (the board or calm-system rules). These are interaction style and brand, not structure.

The skill's own choice, with no line in the source, or a value that differs from it:
- the mapping from purpose to frame;
- the `rem` breakpoints, and 768 px for the table-to-list switch (the pixel value of the source's medium breakpoint was not found);
- the whole page scrolls as one: the side panel does not scroll by itself and the page is not fixed to the window height;
- the side panel has 24 px padding and 40 px between its blocks, and no sticky section headers (the source's rail has no padding and sticky headers);
- the tile minimum is 232 px, not 240, so four tiles fit in a row at 1440 px (the source's own grid would leave one alone); four tiles go 2 by 2 when the column is under 964 px;
- on a phone-width column tiles go two to a row, one when a value is longer than nine characters;
- tiles are not stretched to the tallest tile in a row;
- text blocks capped at 640 px in every frame (the source applies a text width only to some templates);
- the header and the body are capped at 1440 px in every frame, and the page title sits in a header bar in every frame (the documentation template puts its title in the content);
- rows, charts, key and value lists and banners capped at 960 px in the status frame;
- dividers use the track colour, control and card borders use the line colour (the skill has one border token);
- status marks keep six shapes (diamond, square, half ring, ring, filled dot, filled square) so the status does not rely on colour, though the source's dot is one shape;
- the status hues stay six fixed hues so a status reads the same in every brand, except that a completed status (Done) is drawn as a neutral filled dot in the To do grey, because the source says completed states use a neutral dot; the green hue is kept for the success banner only;
- the status mark colours map to banner statuses: info is the progress hue, warning the attention hue, error the blocked hue, success the done hue;
- the document outline is 17 rem wide and sits beside the column as one centred block; links wrap in a row when it is inline; no active-section marker;
- page padding 16 px at 768 px or below, and the document title is smaller there;
- the density tokens (compact, balanced, roomy) are the skill's, mapped to row padding of 4, 8 and 12 px;
- the `updated` line is a supporting-size text, not a timestamp control;
- a table's title is hidden visually and kept as its accessible name, so it does not repeat the section heading;
- the theme control is one button that cycles system, light and dark;
- no radio option is pre-selected when the person must choose.

## Where the source is silent or conflicting

- No pixel row height for a table (the layout guide says 32 to 40 px); about 36 px is used.
- The Kanban board template exists but its source was not read: the board keeps the skill's own structure.
- Hit area: one page says a compact control still needs a 44 px hit area, another says the WCAG 2.5.8 minimum of 24 px. The skill draws 32 px and makes it 44 px on a touch screen. On a screen without touch the 32 px control meets the 24 px minimum but not the 44 px advice.
- Display type weight: one table says 600, another says 400. The skill uses 600.
- The source says repeated status is a dot plus text and calls a solid badge in every row a defect. A badge is not used.
- Content width: the guide says 640 for text and forms and 960 for content pages; the templates use 1440, 1000 and 960 too. Each frame takes the width of its matching template; the caps listed under the own choices are the skill's.
