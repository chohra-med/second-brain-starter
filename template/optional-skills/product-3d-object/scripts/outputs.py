#!/usr/bin/env python3
"""outputs.py <folder> [poster] [poster-dark] [link] [cover] [square] [loop] [reel] [all] [--name "Your brand"]

Everything the object is used for, made from the live object, into <folder>/out/ :
  poster   img/poster.webp, transparent: what the page shows before the 3D has loaded, and without 3D
  poster-dark  the same for a page with a dark mode, img/poster-dark.webp
  link     link-preview-1200x630.jpg, the picture under a shared link
  cover    cover-1280x720.jpg, for a shop page, YouTube and video players
  square   square-1200.jpg
  loop     loop.mp4 1200x750 and loop.gif 800 px, for a README, silent
  reel     reel.mp4 1080x1920, silent, words and object inside the part that Instagram and TikTok show
Length and acts of the films stand in index.html: <script id="film">{"seconds": 11, "do": "open@2.6", "still": 0.3}</script>
A film steps the object's own clock, so it is exact on every machine. It takes about one second per frame without a graphics card.
"""
import argparse, os, shutil, subprocess, sys, tempfile, time
from urllib.parse import quote
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _run import DRAW, acts, chrome, film_plan, frame, play, serve

a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); a.add_argument("folder"); a.add_argument("what", nargs="*", default=["poster", "link"]); a.add_argument("--name", default=""); a.add_argument("--fps", type=int, default=24)
o = a.parse_args(); want = set(o.what); want |= {"poster", "link", "cover", "square", "loop", "reel"} if "all" in want else set(); out = os.path.join(o.folder, "out"); os.makedirs(out, exist_ok=True); url, plan = serve(o.folder), film_plan(o.folder)
try: from PIL import Image
except ImportError: sys.exit("pillow is missing: pip install pillow")


def still(b, k, size, file, clear=False, dark=False):
    p = frame(b, url, k, size, dark=dark, clear=clear, name=quote(o.name) if k == "reel" else "")
    if clear: w, h = p.evaluate("obj.stage.want"); p.set_viewport_size({"width": size[0], "height": round(size[0] * h / w)}); p.wait_for_timeout(200)  # the same frame as on the page, so nothing jumps when the 3D takes over
    play(p, plan["still"]); p.evaluate(DRAW); tmp = os.path.join(out, "_.png"); p.screenshot(path=tmp, omit_background=clear); im = Image.open(tmp); os.makedirs(os.path.dirname(file), exist_ok=True)
    im.save(file, quality=86, method=6) if file.endswith("webp") else im.convert("RGB").save(file, quality=92); os.remove(tmp); p.close(); print(file, f"{os.path.getsize(file) / 1e3:.0f} KB", flush=True)


def film(b, k, size, file):
    p = frame(b, url, k, size, name=quote(o.name) if k == "reel" else ""); d = tempfile.mkdtemp(); n, dt, todo, t0 = round(plan["seconds"] / plan["speed"] * o.fps), plan["speed"] / o.fps, acts(plan["do"]), time.time()
    for i in range(n):
        while todo and i * dt >= todo[0][0]: p.evaluate("a=>{const [n,...r]=a.split(':');obj.act(n,...(r.length?[r.join(':')]:[]))}", todo.pop(0)[1])
        p.evaluate("d=>{const s=Object.values(window.__stages)[0];s.step(d/2,false);s.step(d/2,true)}", dt); p.screenshot(path=f"{d}/{i:05d}.jpg", type="jpeg", quality=93)
    p.close(); subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(o.fps), "-i", f"{d}/%05d.jpg", "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file], check=True); shutil.rmtree(d)
    print(file, f"{os.path.getsize(file) / 1e6:.1f} MB, {n} frames in {time.time() - t0:.0f} s", flush=True)


with chrome() as b:
    if "poster" in want: still(b, "bare", (1400, 1120), os.path.join(o.folder, "img/poster.webp"), clear=True)
    if "poster-dark" in want: still(b, "bare", (1400, 1120), os.path.join(o.folder, "img/poster-dark.webp"), clear=True, dark=True)
    if "link" in want: still(b, "link", (1200, 630), f"{out}/link-preview-1200x630.jpg")
    if "cover" in want: still(b, "cover", (1280, 720), f"{out}/cover-1280x720.jpg")
    if "square" in want: still(b, "plain", (1200, 1200), f"{out}/square-1200.jpg")
    if "loop" in want:
        film(b, "plain", (1200, 750), f"{out}/loop.mp4")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{out}/loop.mp4", "-vf", "fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", f"{out}/loop.gif"], check=True); print(f"{out}/loop.gif", f"{os.path.getsize(f'{out}/loop.gif') / 1e6:.1f} MB")
    if "reel" in want: film(b, "reel", (1080, 1920), f"{out}/reel.mp4")
