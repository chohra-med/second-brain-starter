---
name: product-3d-object
description: "Makes an interactive 3D object for a product from a ready template: page hero, README loop, reel, cover, shared link. Use when the user says 3D object, 3D hero, 3D animation for my product, a toy for my landing page, or wants one more like the DONE button, the house or the brain."
---

# Product 3D object

One product becomes one object that people press, drag and send to a friend. Three finished ones ship as examples: a DONE button that says no, a house where small robots build an app, a brain made of file cards.

The template brings everything that is always the same: white ground, floor of square tiles with a green border, light, shadow, robot, speech bubble, drag, mouse and finger, sound, light and dark, quiet mode, a picture for browsers without 3D, the button "Save the picture". You change one script and the words.

## What to know before you start

- The product, one sentence about it, its link.
- Where the object goes: a page, a README, a reel, a cover. [uses](references/uses.md) has every size and command.
- Tools: Python 3 with three packages (`pip install playwright pillow numpy`), Chrome, and ffmpeg for films. No Node, no build step, nothing is loaded from another server.

## Steps

1. **Idea.** One sentence: what does the visitor press, and what happens that they want to show somebody? Run it through [the six checks](references/idea.md). Offer the user one idea, with a first picture after step 4. A wall of ideas costs them time.
2. **Copy the template.**
   `python3 scripts/new.py <folder> --title "The box that says" --accent "do not open." --name "Product" --link https://...`
   Add `--from button`, `house` or `brain` to start from a finished object instead of the starter box.
3. **Change `js/object.js`.** It has five marked places: the thing, what can be touched, what happens, the loop, every frame. Parts and helpers are in [the kit](references/kit.md). Then change the words in `index.html` between `CHANGE` and `END`, and the film line above them.
4. **Look.** `python3 scripts/look.py <folder> --at 0.3,2.8,4.5`, then with `--frame page`, `--frame phone --dark` and `--frame reel`. Open every picture yourself. The first one has to tell the joke alone.
5. **Poster and check.** `python3 scripts/outputs.py <folder> poster`, then `python3 scripts/check.py <folder>`. Go on at PASS. A FAIL line names what to fix.
6. **Show the user.** First `python3 scripts/check.py <folder> --fresh`: it names every file that changed after the last PASS, also a small CSS line. In Claude, show the folder without `frame.html` and `out/` as a private artifact; the button "Save the picture" needs the capability `downloads`. Anywhere else: `python3 -m http.server` in the folder, because a page opened from disk cannot load the scripts. Then back to step 3 with their comments.
7. **After their yes:** `python3 scripts/outputs.py <folder> all` makes link preview, cover, square, README loop and reel. Films are silent. Without a graphics card one picture of a film takes about a second, so a film takes a few minutes.

## Rules

- **Ground:** pure white, ink in dark mode. The object brings the colour, the ground does not.
- **One colour, one job.** Green goes, blue checks, violet thinks, red stops, white makes. Exact values, limits and how to use your own brand: [colours](references/colours.md).
- **The floor stays under every object.** It is what makes the objects look like one family.
- **One green part:** the part you press. The marked words of the headline are the only other green area.
- Short words. No long dash. No promise the product cannot keep, no numbers without a source.
- **What it says is true.** List every sentence of the object with the place where the product does it, before anybody outside sees it.
- Nothing goes on a site, into a README or online without the user's yes.

## Files

| Path | What |
|---|---|
| `assets/template/` | the page, the frame for pictures, fonts with their licences |
| `assets/template/js/` | change `object.js`. The page reads the others and they stay as they are: `easy.js`, `kit.js`, `embed.js`, `letters.js`, and the 3D library with `three.module.min.js`, `RoundedBoxGeometry.js`, `BufferGeometryUtils.js` |
| `assets/examples/` | the three finished objects and their words, to start from or to copy a part from: `button.js`, `house.js`, `brain.js` (it reads `gyri.js`, the shape of the brain) |
| `scripts/new.py` | starts a new folder |
| `scripts/look.py` | one picture for every second you name |
| `scripts/check.py` | buttons, mouse, finger, colours, three widths, quiet mode, no 3D, weight, words |
| `scripts/outputs.py` | poster (light and dark), link preview, cover, square, README loop, reel |
| `scripts/selftest.py` | plants twelve known mistakes and wants `check.py` to find them all (five to ten minutes); run it after a change to a script, `kit.js`, `easy.js` or `embed.js` |
| `scripts/letters.py` | raised letters from another font |
| `scripts/_run.py` | the small web server and browser that the other scripts share, do not run it |
| `references/` | [idea](references/idea.md), [kit](references/kit.md), [colours](references/colours.md), [uses](references/uses.md) |

## When something is wrong

| You see | Do |
|---|---|
| the object is cut off | make `view.size` larger, move the middle with `view.at` |
| it looks far away or tiny | make `view.size` smaller; it is the width and height the picture must show |
| a part does not react | `touch(part, 'id')` and an entry in `tap`; then check that nothing lies on top of the canvas |
| texts are drawn in the wrong font | draw them again in `document.fonts.ready.then(...)`, as the starter does |
| a film shows something at the wrong second | a `setTimeout` runs on the wall clock; use `after(seconds, fn)` |
| two colours blend into a third | go through white. Red to green passes orange |
| the page can be pushed sideways on a phone | something is wider than its column; run `check.py <site>/public --page <page>` on the real page too, not only on the template |
| slow on a phone | the kit lowers the picture quality by itself and never plays in slow motion. If it is still heavy: `bake(group)` joins parts of one material, `InstancedMesh` for many copies |

## Report

Say where the folder is, the last line of the check, which pictures you looked at, and what was not tested (a real phone, five strangers for the one-second test).
