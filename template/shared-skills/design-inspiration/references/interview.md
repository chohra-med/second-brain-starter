# Interview

Ask first, generate second. Nothing is designed, coloured or built until the person has answered, or has said "you choose" for each question.

## Rules

- At most 7 questions, in this order. Plain words.
- Ask one at a time, or all in one message if the person prefers. Never ask anything else before the brief is written.
- Show each question with its lettered options and your recommendation, so the person can answer with a letter.
- The person may answer with a letter, in their own words, or with "you choose". For "you choose", use the recommendation and record the answer as "recommended, not chosen by the person".
- Write each answer in the person's own words, next to the option it chose, into `answers.q1` to `answers.q7` of the design brief.
- Do not lead. Do not show profile names or rule ids.
- When all answers are in, read the brief back in plain words (five lines at most) and ask if anything should change. Only then go on.
- A product the person names is a mood, not an asset. Record why they like it in a few words (`inspirations[].mood`), keep the name in `inspirations[].named`, and never copy its name, logo, colours, fonts, icons or screens. The name is used only to find that design's own public guidelines, and only with the person's yes (the detailed edition has a workflow for this in `references/new-profile.md`; without it, ask the person for profile none).

## Where each answer goes

| Question | Brief field |
|---|---|
| 1 Which designs do you love | `inspirations` (one or two) |
| 2 What is the page for | `purpose` (it also picks the page frame) |
| 3 Who looks at it, on which device | `audience` |
| 4 How much should fit on the screen | `density` |
| 5 Colours and mood | `brand.colours` (`primary`; a second accent as `secondary`; the colour of the greys as `neutral`), `brand.name`, `brand.fontName`, `mood` |
| 6 Light, dark or both | `themes` |
| 7 What must never appear | `never`, `neverOwn` |

## The questions

1. **Which designs do you love?** Pick up to two kinds, or name any app or website whose look you enjoy using.
   - A. Card boards with columns (work moves from "to do" to "done").
   - B. Calm system apps (big titles, tidy grouped lists, sheets that slide up).
   - C. Dense data tables and charts for analysing numbers.
   - D. Editorial pages (long reading, strong type, few controls).
   - E. Something else: write the name of any product, or describe it, or send a screenshot.
   - Recommendation: A and B when the page shows the state of work (a status page, a dashboard of tasks). Both have written rules, so no web reading is needed. For C, D or E a new profile is written from that design's own public guidelines, which needs the person's yes to read the web.
   - If the person names a product, ask what they like about it in a few words and record that.

2. **What is the page for?**
   - A. Seeing what is happening right now.
   - B. Deciding what needs me next.
   - C. Looking things up when I need them.
   - D. Showing progress to other people.
   - Recommendation: B for a status page. It puts "what needs me" first.

3. **Who looks at it, and on which device?**
   - A. Only me, on a laptop.
   - B. Only me, on laptop and phone.
   - C. A small team, on laptops.
   - D. Anyone, including a shared screen.
   - Recommendation: B. It makes the phone layout part of the first version.

4. **How much should fit on the screen?**
   - A. Roomy: fewer things, more space.
   - B. Balanced.
   - C. Compact: as much as possible.
   - Recommendation: B. Switch later if it feels wrong.

5. **Which colours are yours, and what mood?** Give up to three brand colours as hex values, the brand's name, and the name of your brand font if you have one. For each colour after the first, say where it goes: is it a second brand colour (an accent, used for the second chart series), or the colour of your greys (the page ground, lines and secondary text)? A grey that is only the colour of your greys is recorded as `neutral`; a second brand colour as `secondary`. If you have none, say so: a neutral placeholder is used and marked as a placeholder. The script reports how each colour was used.
   - A. Calm and neutral with one accent colour from your brand.
   - B. Warm.
   - C. Cool.
   - D. Bold.
   - Recommendation: A. One accent tells the eye what can be pressed, and colour then keeps its meaning.

6. **Light, dark, or both?**
   - A. Follow my device.
   - B. Always light.
   - C. Always dark.
   - D. Both, with a switch on the page.
   - Recommendation: A, with the switch only if others will use the page. Both themes are always checked for contrast.

7. **What must never appear?** Choose any, and add your own.
   - A. Red, unless something is really blocked.
   - B. Jargon without an explanation.
   - C. Things that move or pop up by themselves.
   - D. Numbers without where they come from.
   - Recommendation: choose all four, then add your own. They keep colour meaningful, words clear, the page calm and the numbers trusted.

## After the answers

Write `design-brief.json` (see `brief-schema.md`) and run `check-brief`. The look of the page stays NOT CHECKED until the person has seen it in light and dark at phone and desktop width.
