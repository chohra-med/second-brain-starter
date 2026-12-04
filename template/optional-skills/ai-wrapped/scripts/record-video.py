#!/usr/bin/env python3
"""Record a smooth scroll through the AI Wrapped page as an mp4.
Usage: record-video.py <ai-wrapped.html> <out.mp4> [--width 1080 --height 1920] [--seconds 34] [--fps 30]
Frames are captured one by one at fixed scroll positions with the browser clock stepped by hand, so the result is
smooth whatever the machine speed. Needs Python Playwright (Chromium) and ffmpeg. Use a page built with --sample
when the video will be shared."""
import sys, pathlib, subprocess, tempfile, argparse, math
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument("src"); ap.add_argument("out")
ap.add_argument("--width", type=int, default=1080); ap.add_argument("--height", type=int, default=1920)
ap.add_argument("--seconds", type=float, default=34); ap.add_argument("--fps", type=int, default=30)
a = ap.parse_args()
src, out = pathlib.Path(a.src).resolve(), pathlib.Path(a.out).resolve()
out.parent.mkdir(parents=True, exist_ok=True)
frames = int(a.seconds * a.fps)
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": a.width, "height": a.height}, device_scale_factor=1)
    # The page clock is stepped by hand: scripts and animation frames through Playwright's clock, CSS transitions and
    # animations by pausing each one and setting its time. Every frame is then exact, whatever the machine speed.
    pg.clock.install()
    pg.goto(src.as_uri()); pg.evaluate("document.fonts.ready"); pg.clock.run_for(800)
    STEP = """() => { const now = performance.now();
      for (const a of document.getAnimations()) {
        if (a.__t0 === undefined) { a.__t0 = now; a.pause(); }
        const end = a.effect ? a.effect.getComputedTiming().endTime : 0, t = now - a.__t0;
        if (Number.isFinite(end) && t >= end) a.finish(); else a.currentTime = t;
      } }"""
    def advance(i):
        pg.clock.run_for(round(1000 * (i + 1) / a.fps) - round(1000 * i / a.fps))
        pg.evaluate(STEP)
    story = pg.evaluate("document.querySelector('.story').offsetHeight - innerHeight")
    tops = pg.evaluate("[...document.querySelectorAll('.page > .card')].map(c => c.offsetTop)")
    # path: 38% of the time through the pinned story, then card to card with a short hold on each
    story_f = int(frames * 0.38); per = (frames - story_f) / len(tops)
    def y_at(i):
        if i < story_f:
            u = i / story_f; return story * (0.5 - 0.5 * math.cos(math.pi * u)) if u < 1 else story
        k = (i - story_f) / per; n = min(len(tops) - 1, int(k)); f = k - n
        start = story if n == 0 else tops[n - 1]
        move = min(1, f / 0.45); e = move * move * move * (move * (6 * move - 15) + 10)  # smootherstep travel, then hold
        return start + (tops[n] - start) * e
    for i in range(frames):
        pg.evaluate(f"scrollTo(0,{y_at(i):.2f})")
        advance(i)
        pg.screenshot(path=f"{tmp}/f{i:05d}.png")
    b.close()
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-framerate", str(a.fps), "-i", f"{tmp}/f%05d.png", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium", "-movflags", "+faststart", str(out)], check=True)
print("wrote", out, f"{frames} frames at {a.fps} fps")
