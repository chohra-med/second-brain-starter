# Where an object goes, and how

One folder feeds every place. `outputs.py` makes the files, the page itself needs none of them except the poster.

| Place | File | Size | Command |
|---|---|---|---|
| Page, first screen | the live object, poster behind it | fills its box | two lines, see below |
| Shared link | `out/link-preview-1200x630.jpg` | 1200 x 630 | `outputs.py <folder> link` |
| README | `out/loop.gif`, or `loop.mp4` where the host plays it | 800 px, 1200 x 750 | `outputs.py <folder> loop` |
| Reel, TikTok, Shorts | `out/reel.mp4`, silent | 1080 x 1920 | `outputs.py <folder> reel --name "Your brand"` |
| Shop page, YouTube, video player | `out/cover-1280x720.jpg` | 1280 x 720 | `outputs.py <folder> cover` |
| Post, profile, card | `out/square-1200.jpg` | 1200 x 1200 | `outputs.py <folder> square` |

## On a page

Copy `js/` (your object, `kit.js`, `easy.js`, `letters.js`, `embed.js`, `embed.css`, the three library files) and the poster to the site. Then:

```html
<link rel="stylesheet" href="/assets/objects/embed.css">
<section data-o3>
  <button class="j-go" data-act="open">Open it</button>
  <p data-say role="status"></p>
  <div class="o3" data-object="/assets/objects/box.js"><img class="o3-poster" src="/assets/objects/box.webp" alt="A white box that says do not open"></div>
</section>
<script type="module" src="/assets/objects/embed.js"></script>
```

- `embed.js` loads the 3D after the page, when it comes near the screen. The poster is the picture until then, so the page stays as fast as before. People who save data start it with their first press.
- Light and dark follow `data-mode` or `data-theme` on `<html>`, else the system.
- Everything comes from the site itself. No outside address, so a strict content policy is fine.
- `data-act="name"` calls an act, `data-act="name:value"` passes a value, an `<input data-act="sign">` passes what is typed.
- `data-show="phase:wait"` on a button: it is only there while the state `phase` of the object is `wait` (the yes button of the house).
- `[data-picture]` saves the current picture with the headline. Outside an artifact add `data-anywhere` to show it.
- Several objects on one page work, each in its own `[data-o3]`.
- The box needs a height. `--o3-bleed:-40px -60px` lets the floor reach past the box.
- React or Next.js: put the files in `public/`, write the markup in the component, load `embed.js` with a module script tag, and call `window.o3scan()` when the markup is there.
- A page with a light and a dark mode needs two posters, or the picture jumps when the 3D takes over: `outputs.py <folder> poster poster-dark`, then `data-light` and `data-dark` with both addresses on the `<img>`.
- The object tells the page what happens with an event `o3` on the `[data-o3]` element. `detail.runs` counts what visitors did, ready for your statistics.

## In a README

GitHub plays a GIF everywhere. Keep it under 5 MB and link it to the page: a README cannot run the live object. Give it a real alt text.

## In a reel

The frame keeps words from x 110 to 970 and the object above the caption area, because Instagram enlarges the film and cuts 57 px on each side, and TikTok covers the bottom. Films are silent: add the sound in the app. Set the "AI-generated" label if the platform asks for it.
