# Local bindings (fill in once for your product)

Read this when the skill runs. It holds the paths, tools and owners that differ from one product to the next, so the steps in `SKILL.md` stay the same everywhere. Replace each "Fill in" with your answer. When a row is still empty at run time, ask the person once and write the answer here.

| Need | Where |
| --- | --- |
| Theme file (the only source of token values) | Fill in: the CSS file with the `@theme { ... }` block or the `:root { ... }` custom properties, for example `src/global.css`. |
| How tokens become class names | Fill in: the rule or document of your styling setup that maps tokens to class names, if there is one. |
| Existing components | Fill in: the folder of the base components (buttons, inputs, sheets and so on), the feature folders beside it, and where the screens live, for a reference screen. |
| Brand notes and contrast pairs | Fill in: your brand file, for example `00-Meta/Brand.md`, section Visual. |
| Accessibility rule | Fill in: the level your product follows (for example WCAG 2.2 AA), the file that says so, and what to do when a design colour fails it (for example: the nearest passing token and a note to the designer). |
| Design file | Fill in: where the link to the design file is written down, used exactly as written there, and how your assistant reads it (for example a design-tool plugin). Reading a design tool is an outside request: say what you send before the call. Where the design tool gives spacing values for a part, they set the spacing. |
| Writing a chosen option into the design file | Only on the person's go for that file, through the design tool's own route. |
| Contrast tool | `node .claude/skills/design-check/contrast.mjs` (or the `.agents/skills/design-check/` copy), from the `design-check` skill, or your own. |
| Reference screenshots of the running app | Fill in: how to get one (a simulator, an emulator or a browser), after the load check of the `session-control` skill. |
| Ticket's design folder | Fill in: where `design-source.md` and the mock go, for example `specs/<feature>/design/` in the app repository. |
| Implementation route | Fill in: how a design input becomes code, for example the repository's `/sdd` procedure or the `factory` skill; `design-source.md` is its design input. |
| Review of the built screen | The `design-check` skill. |
| Ticket comment with the options | Fill in: your ticket tool's draft route. This skill posts nothing. |
