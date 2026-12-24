#!/usr/bin/env python3
"""look.py <folder> [--at 0.3,2.8,4.5] [--do "open@2.6"] [--frame plain|reel|link|cover|page|phone] [--dark] [--out DIR]

One picture for every second you name. Look at them yourself before anybody else does.
page and phone show the real page (1440x900 and 390x844), the others show frame.html.
"""
import argparse, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _run import DRAW, acts, chrome, film_plan, frame, listen, play, serve

SIZE = {"plain": (1200, 750), "reel": (1080, 1920), "link": (1200, 630), "cover": (1280, 720), "page": (1440, 900), "phone": (390, 844)}
a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
a.add_argument("folder"); a.add_argument("--at", default="0.3"); a.add_argument("--do", default=None); a.add_argument("--frame", default="plain", choices=SIZE); a.add_argument("--dark", action="store_true"); a.add_argument("--out")
o = a.parse_args(); out = o.out or os.path.join(o.folder, "out"); os.makedirs(out, exist_ok=True); url = serve(o.folder); plan = acts(o.do if o.do is not None else film_plan(o.folder)["do"])
with chrome() as b:
    if o.frame in ("page", "phone"):
        p = b.new_page(viewport=dict(zip(("width", "height"), SIZE[o.frame])), color_scheme="dark" if o.dark else "light")
        listen(p).add_init_script("window.__film=true"); p.goto(url + "/index.html"); p.wait_for_function("window.__live&&Object.values(window.__live)[0]", timeout=90000); p.evaluate("window.obj=Object.values(window.__live)[0]"); p.wait_for_timeout(350)
    else: p = frame(b, url, o.frame, SIZE[o.frame], o.dark)
    t = 0.0
    for s in sorted(float(x) for x in o.at.split(",")):
        t = play(p, s, plan, t); p.evaluate(DRAW); f = os.path.join(out, f"look-{o.frame}{'-dark' if o.dark else ''}-{s:g}.png"); p.screenshot(path=f); print(f)
    for e in p.errs: print("ERROR", e)
    r = p.evaluate("()=>{const r=Object.values(window.__stages)[0].renderer.info;return [r.render.calls,r.render.triangles]}"); print(f"{r[0]} draw calls, {r[1]:,} triangles")
