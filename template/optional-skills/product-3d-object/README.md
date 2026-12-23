<div align="center">

# product-3d-object

**Your product as a 3D object people can press. From a template, with your AI agent.**

![Three objects made with this skill: a DONE button under a guard, a house where small robots build an app, and a brain made of file cards](docs/images/objects.jpg)

Created by [**Malik Chohra**](https://malikchohra.com/start?utm_source=github&utm_medium=readme&utm_campaign=hub) · [Code Meet AI newsletter](https://codemeetai.substack.com?utm_source=github&utm_medium=readme&utm_campaign=newsletter)

</div>

---

My landing pages had flat pictures and short films. I wanted one thing per product that a visitor can press, drag and send to a friend. Claude Opus 5.6 built the first four with me in one day. This skill is what we kept: the template, three of the objects, the checks and the rules we learned on the way.

## Start

1. Copy the skill into Claude Code.

```sh
git clone https://github.com/chohra-med/second-brain-starter.git
mkdir -p ~/.claude/skills
cp -r second-brain-starter/template/optional-skills/product-3d-object ~/.claude/skills/
```

2. Install the three packages the checks use. Chrome has to be installed too, and ffmpeg if you want films.

```sh
pip install playwright pillow numpy
```

3. Open Claude Code in your project and say what you sell:

```
Make a 3D object for my product: an app that finds the cheapest train. Use product-3d-object.
```

It proposes one idea, builds it, looks at its own pictures and shows you the page. You say what is wrong, it goes on.

![The DONE button: a robot reaches for it, the lid slams shut, three checks run, one fails and is fixed, then the lid opens](docs/images/done-button.gif)

## Try it without an agent

```sh
cd ~/.claude/skills/product-3d-object
python3 scripts/new.py /tmp/my-box
python3 -m http.server 8000 --directory /tmp/my-box
```

Open http://localhost:8000. That is the starter: a box that says do not open. Use `--from button`, `--from house` or `--from brain` for the finished ones.

## What you get

| | |
|---|---|
| A page | headline, buttons and the live object, light and dark, phone and desktop |
| For your site | two lines of HTML. The 3D loads after the page, a picture stands there until then |
| For a README | a loop as GIF and MP4 |
| For social | a 1080 x 1920 film, a cover, a square, a link preview |
| A check | real clicks and taps on every button, three screen widths, colours, quiet mode, no 3D, weight |

The starter page is 344 KB on the wire with three.js, the fonts and the still picture. The brain has 3,100 parts and needs 527 KB. No build step, no other server, no tracking.

## The rules behind it

1. **One second.** The first picture alone has to say what is going on.
2. **The first press does something nobody expects.** The lid slams shut.
3. **One colour, one job.** Green goes, blue checks, violet thinks, red stops, white makes.
4. **It is true.** The object shows what the product really does.

All six checks for an idea are in [references/idea.md](references/idea.md). Your own brand colours: [references/colours.md](references/colours.md).

## What it cannot do

- It draws with simple shapes: boxes, cylinders, letters, thousands of small parts. No photos of real products, no people, no scanned models.
- The films are silent. Add the sound in the app where you post.
- It was made and tested in a Claude chat with its own cloud computer. Claude Code reads the same `SKILL.md`. Other agents can read it too, but I have not tried them.
- The checks ran in Chrome on Linux. On your machine the first run tells you what is missing.

## Licence

MIT, see [LICENSE](LICENSE). three.js is MIT, its licence is in `assets/template/js/`. The two fonts, Hanken Grotesk and Instrument Serif, are under the SIL Open Font License, their licences are in `assets/template/fonts/`.

**Next:** the skill lives in the [Second Brain Starter](https://github.com/chohra-med/second-brain-starter), a free folder that lets your AI continue where you stopped.
