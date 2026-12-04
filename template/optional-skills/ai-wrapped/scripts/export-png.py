#!/usr/bin/env python3
"""Export each AI Wrapped card as a 1080x1920 PNG. Usage: export-png.py <ai-wrapped.html> <png-dir>"""
import sys, pathlib
from playwright.sync_api import sync_playwright
src, outdir = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2])
outdir.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1080, "height": 1920})
    pg.goto(src.as_uri() + "?export")
    pg.evaluate("document.fonts.ready")
    pg.wait_for_timeout(900)
    ok = pg.evaluate("document.fonts.check('900 40px \"Hanken Grotesk\"') && document.fonts.check('40px \"Instrument Serif\"')")
    if not ok: print("WARNING: web fonts did not load, PNGs use fallback fonts")
    cards = pg.query_selector_all(".card")
    for i, el in enumerate(cards, 1):
        el.screenshot(path=str(outdir / f"ai-wrapped-{i:02d}-{el.get_attribute('id')}.png"))
    print("fonts ok" if ok else "fonts FALLBACK", "cards:", len(cards))
    b.close()
