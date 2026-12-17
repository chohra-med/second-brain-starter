# Design brief: schema

`design-brief.json` is the one record of the person's answers. `inspire.mjs check-brief` validates it, `checklist` reads its profiles, `tokens` reads its brand and density, and `scan-output` reads the product names in it. The file is strict: a field not listed here is an error.

## Fields

| Field | Required | Allowed values |
|---|---|---|
| `schema` | yes | the number 1 |
| `brand.name` | yes | text, 1 to 60 characters |
| `brand.colours.primary` | yes | `#RRGGBB` |
| `brand.colours.secondary` | no | `#RRGGBB`; a second brand colour (an accent): it becomes chart series 2. Without it, series 2 is the main colour at another lightness; a hue the brand does not have is never invented |
| `brand.colours.neutral` | no | `#RRGGBB`; the colour of the person's greys: gives only the hue and a little of the saturation of the page ground, lines and secondary text, and the grey chart series. The same grey given as `secondary` would instead be a data colour |
| `brand.fontName` | no | letters, digits and spaces, 1 to 40 characters; placed first in the font stack by name, never loaded |
| `purpose` | yes | `decide`, `monitor`, `lookup`, `report` |
| `audience` | yes | `me-laptop`, `me-laptop-phone`, `team`, `anyone` |
| `density` | yes | `roomy`, `balanced`, `compact` |
| `mood` | yes | `calm`, `warm`, `cool`, `bold` |
| `themes` | yes | `follow-device`, `light`, `dark`, `both-switch` |
| `never` | yes | a list (may be empty) of `red-unless-blocked`, `jargon`, `self-moving`, `unsourced-numbers` |
| `neverOwn` | no | at most 5 texts of at most 120 characters |
| `inspirations` | yes | 1 or 2 items, see below |
| `answers` | no | `q1` to `q7`, each a text of at most 500 characters, in the person's words |

Each item of `inspirations`:

| Field | Required | Allowed values |
|---|---|---|
| `kind` | yes | `board`, `calm-system`, `dense-table`, `editorial`, `other` |
| `profile` | yes | `board`, `calm-system`, `custom`, `none` |
| `mood` | yes | the person's words on why they like it, at most 200 characters |
| `named` | no | a product the person named, at most 60 characters; used only to find its public guidelines and to scan the output for its name |
| `sourceGuidelines` | no | one address that starts with the secure scheme, no query, no fragment, at most 200 characters: the design's own public guidelines |
| `profileFile` | when `profile` is `custom` | a relative path to a rules file that ends in `.md`, inside the folder of the brief |

## Rules the script enforces

- Colours are `#RRGGBB` only (six hex digits). No short form, no names, no `rgb(`.
- At most 2 inspirations. The same profile twice is an error.
- The built-in `board` profile fits kind `board`, and `calm-system` fits kind `calm-system`. Any kind may use `custom` or `none`. `none` means no inspiration rules; the contrast rules and the fix catalogue still apply.
- No web address anywhere except `sourceGuidelines`. A person who types an address in an answer is asked to name the product instead.
- No control or invisible characters in any text.
- The file is at most 64 KB.
- Exit 0 prints `OK`. Exit 2 prints one line per problem, each starting with the field's path.

## A custom profile file

A custom profile uses the same five-column table as the built-in profiles (the detailed edition describes how to write one in `references/new-profile.md`). Rule ids are one to three capital letters and a number, and must not start with B, C, F, H or K, which belong to the built-in profiles, the fix catalogue, the hard limits and the conditional rows.

## Example

See `examples/design-brief.example.json` (an invented brand). `examples/tokens.example.json` is what `tokens` makes from it.
