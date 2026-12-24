# Colours: one colour, one job

The ground is the ground, and every button has the colour of what it does. When everything is green, green says nothing.

| Colour | Hex | In the kit | Job | Text on it |
|---|---|---|---|---|
| Signal green | #CCF63A | `M.lime`, `C.lime`, `.j-go` | go, yes, done; the border of the floor; the eyes of the robot | ink |
| Light blue | #A8D6FF | `M.sky` | first check (Tester) | ink |
| Blue | #4CABF9 | `M.blue`, `.j-check` | a check, or the second one (Verifier) | ink |
| Dark blue | #1560C8 | `M.navy` | third check (Reviewer) | white |
| Violet | #BA8FF5 | `M.violet`, `.j-think` | think, plan, remember | ink |
| Red | #E6261F | `M.red`, `.j-stop` | stop, fix, clear | white |
| White | #F7F8F2 | `M.white`, `M.bone` | make, build, everything neutral | ink |
| Ink | #0C0F0A | `M.ink`, `M.black` | frames, screens, lids, text | #F5F7EE |

Ground: #FFFFFF in light, #0C0F0A in dark. On white, thin white parts get a fine ink edge (see the file cards in `assets/examples/brain.js`).

The page around the object stays calm: one filled button in the colour of the part you press.

## Limits that `check.py` measures

| Rule | Limit | Why this number |
|---|---|---|
| ground | the four corners are white or ink | on a coloured ground the object gets lost |
| signal green | 11 percent of the picture at most | the examples have 4 to 9 percent. A version with 22 percent looked loud and was thrown away |
| second green | none | two greens side by side look like a mistake |
| orange and amber | none | red and orange next to each other read as one warning |

## Mixing

Never fade one job colour into another. Red to green passes orange. Go through white: colour, white for a moment, new colour. The DONE button flashes white once when the third check passes, and stays green.

## Your own colours

The jobs stay, the values are yours:

1. `js/kit.js`, first line with `export const C`: change `lime` (the part you press, the border of the floor, the eyes) and, if you want, `blue`, `violet` and `red`.
2. `index.html`: the same values in `.j-go`, `.j-check`, `.j-think`, `.j-stop`, and in `h1 i` (the marked words).
3. `python3 scripts/check.py <folder> --own-colours`: it then measures the ground only, not the green and the orange.
4. Look at the text on every coloured part again. Dark text needs a light colour under it, at least 4.5 to 1.
