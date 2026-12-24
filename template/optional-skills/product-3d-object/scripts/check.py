#!/usr/bin/env python3
"""check.py <folder> [--page index.html] [--quick] [--fresh] : is this object ready to show? One line per rule, then PASS or FAIL.

On a real site: check.py <site>/public --page spec-harness/index.html (colours need frame.html beside the page, so they are left out there)

  buttons    a real click on every button of the page changes something
  mouse      a real mouse finds every part that can be touched, presses it, and it answers (1440 wide)
  finger     the same with a real finger tap (390 wide)
  colours    ground white or ink, little signal green, no second green, no orange; light and dark, at rest and after every act
  page       no script error, no sideways scrolling at 390, 768 and 1440, the first button visible on a phone without scrolling
  calm       people who asked for less motion get no loop, no breathing and no blinking
  no 3D      without 3D the poster stays and the page still works
  weight     what a visitor loads
  words      no long dash, no setTimeout in the object (films and tests run on the object's own clock)
--quick leaves out finger, calm and no 3D.
--own-colours is for a brand with other colours: only the ground is measured, not the green, the second green and the orange.
--fresh runs nothing: it only says if page or object changed after the last PASS. Use it right before you publish or hand over.
"""
import argparse, glob, gzip, hashlib, io, json, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _run import DRAW, STEP, chrome, listen, serve

a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); a.add_argument("folder"); a.add_argument("--page", default="index.html"); a.add_argument("--quick", action="store_true"); a.add_argument("--own-colours", action="store_true"); a.add_argument("--fresh", action="store_true"); o = a.parse_args()
try: import numpy as np; from PIL import Image
except ImportError: sys.exit("NOT MEASURED: numpy and pillow are missing")
ROOT, PAGE = os.path.abspath(o.folder), os.path.join(os.path.abspath(o.folder), o.page); STAMP = os.path.expanduser(f"~/.cache/product-3d-object/{hashlib.sha256(PAGE.encode()).hexdigest()[:16]}.json")


def now():
    """what the page and the folder of its object look like right now"""
    if not os.path.exists(PAGE): sys.exit(f"no {o.page} in {ROOT}")
    objs = re.findall(r'data-object="([^"]+)"', open(PAGE, encoding="utf-8").read()); dirs = {os.path.dirname(os.path.join(ROOT, x.lstrip("/")) if x.startswith("/") else os.path.normpath(os.path.join(os.path.dirname(PAGE), x))) for x in objs}
    return {os.path.relpath(f, ROOT): hashlib.sha256(open(f, "rb").read()).hexdigest() for f in [PAGE, *[f for d in sorted(dirs) for f in glob.glob(d + "/*") if os.path.isfile(f)]]}


def finish():
    ok = all(rows)
    if ok and not o.quick: os.makedirs(os.path.dirname(STAMP), exist_ok=True); json.dump({"at": time.strftime("%d %b %Y, %H:%M"), "files": START}, open(STAMP, "w"))
    print("PASS" if ok else "FAIL"); sys.exit(0 if ok else 1)


if o.fresh:
    old = json.load(open(STAMP)) if os.path.exists(STAMP) else None; cur = now()
    if not old: print("FAIL  fresh     this page was never checked to the end"); sys.exit(1)
    diff_ = [f for f in sorted({*old["files"], *cur}) if old["files"].get(f) != cur.get(f)]
    print(f"FAIL  fresh     changed after the check of {old['at']}: {', '.join(diff_[:6])}" if diff_ else f"PASS  fresh     nothing changed since the check of {old['at']}"); sys.exit(1 if diff_ else 0)
url, rows, START = serve(o.folder, o.page), [], now()
GREEN, SECOND, ORANGE = .11, .006, .002   # share of the picture. The examples: 4 to 9 percent green. A round with 22 percent looked loud and was thrown away


def row(rule, bad, note=""):
    rows.append(not bad); print(f"{'FAIL' if bad else 'PASS'}  {rule:<9} {('; '.join(bad[:6]) if bad else note)}", flush=True)


def shares(png):
    im = Image.open(io.BytesIO(png)).convert("RGB"); w, h = im.size; im = im.resize((400, round(400 * h / w))); x = np.asarray(im, float) / 255; mx, mn = x.max(2), x.min(2); d = mx - mn + 1e-9; r, g, b = x[..., 0], x[..., 1], x[..., 2]
    hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60; sat = d / (mx + 1e-9)
    lime = (abs(hue - 73) < 12) & (sat > .45) & (mx > .45); second = (hue > 92) & (hue < 172) & (sat > .32) & (mx > .22); orange = (hue > 16) & (hue < 52) & (sat > .5) & (mx > .4)
    corners = [tuple(int(v * 255) for v in x[j, i]) for j in (2, -3) for i in (2, -3)]; return lime.mean(), second.mean(), orange.mean(), corners


def colours(png, dark, when):
    li, se, orr, corners = shares(png); ground = (12, 15, 10) if dark else (255, 255, 255); bad = []
    if any(max(abs(c - k) for c, k in zip(q, ground)) > 14 for q in corners): bad.append(f"{when}: the ground is {corners[0]}, not {'ink' if dark else 'white'}")
    if o.own_colours: return bad, li
    if li > GREEN: bad.append(f"{when}: {li:.0%} signal green, {GREEN:.0%} is the most")
    if se > SECOND: bad.append(f"{when}: a second green ({se:.1%})")
    if orr > ORANGE: bad.append(f"{when}: orange ({orr:.1%})")
    return bad, li


SEE = "i=>{const b=document.querySelectorAll('.o3[data-object]')[i].closest('[data-o3]')||document.body,o=__obj(i);return JSON.stringify(o.state())+[...b.querySelectorAll('[data-say],.o3-bub')].map(e=>e.textContent+e.className).join('|')}"
OBJ = "window.__obj=i=>{const s=document.querySelectorAll('.o3[data-object]')[i];return Object.values(window.__live||{}).find(o=>s.contains(o.stage.canvas))}"
WAVES = "i=>__obj(i).stage.waves||0"
SNAP = "i=>{const s=__obj(i).stage;s.draw();const c=document.createElement('canvas');c.width=160;c.height=120;const x=c.getContext('2d');x.drawImage(s.canvas,0,0,160,120);return [...x.getImageData(0,0,160,120).data]}"
GO = "([i,n])=>{const s=__obj(i).stage;try{for(let k=0;k<n;k++)s.step(.02,false)}catch(e){console.error('thrown: '+e.message)}}"  # an object that stops with an error is reported in the row page


def open_page(b, w, h, touch=False, still=False, dark=False):
    c = b.new_context(viewport={"width": w, "height": h}, has_touch=touch, reduced_motion="reduce" if still else "no-preference", color_scheme="dark" if dark else "light"); p = listen(c.new_page())
    p.add_init_script("window.__film=true;" + OBJ); p.goto(f"{url}/{o.page}"); return p


def show(p, i):
    p.evaluate("i=>document.querySelectorAll('.o3[data-object]')[i].scrollIntoView({behavior:'instant',block:'center'})", i); p.wait_for_function("i=>__obj(i)", arg=i, timeout=90000); p.wait_for_timeout(350); p.evaluate(GO, [i, 5])


def diff(p, i, before): return float(np.abs(np.array(p.evaluate(SNAP, i), float) - np.array(before, float)).mean())


def around(p, i, at):
    """the picture right around the point that is pressed"""
    return np.array(p.evaluate("""([i,q])=>{const s=__obj(i).stage;s.draw();const r=s.canvas.getBoundingClientRect(),k=s.canvas.width/r.width,c=document.createElement('canvas');c.width=c.height=48;const x=c.getContext('2d');x.drawImage(s.canvas,(q[0]-r.left-70)*k,(q[1]-r.top-70)*k,140*k,140*k,0,0,48,48);return [...x.getImageData(0,0,48,48).data]}""", [i, at]), float)


def moved(p, i, at, windows):
    """how much the picture changes in 0.12 seconds, for some windows in a row"""
    out, last = [], around(p, i, at)
    for _ in range(windows): p.evaluate(GO, [i, 6]); now = around(p, i, at); out.append(float(np.abs(now - last).mean())); last = now
    return out


def sample(p, i):
    """which part lies under which point of the screen, asked through real pointer moves"""
    box = p.evaluate("i=>{const s=__obj(i).stage,c=s.canvas.getBoundingClientRect();s.draw();return [Math.max(0,c.left),Math.max(0,c.top),Math.min(innerWidth,c.right),Math.min(innerHeight,c.bottom)]}", i)
    return p.evaluate("""([i,b])=>{const s=__obj(i).stage,f={};for(let a=0;a<46;a++)for(let c=0;c<30;c++){const x=b[0]+(a+.5)*(b[2]-b[0])/46,y=b[1]+(c+.5)*(b[3]-b[1])/30;if(document.elementFromPoint(x,y)!==s.canvas)continue;
        s.canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:y,pointerType:'mouse',bubbles:true}));if(s.hover)(f[s.hover]=f[s.hover]||[]).push([x,y])}s.canvas.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse'}));return f}""", [i, box])


def point(p, i, part, pts):
    """a point where this part is right now"""
    return p.evaluate("""([i,pts,id])=>{const s=__obj(i).stage;s.draw();const ok=pts.filter(q=>{s.hover=null;s.canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:q[0],clientY:q[1],pointerType:'mouse',bubbles:true}));const h=s.hover;s.canvas.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse'}));return h===id});return ok[ok.length>>1]||null}""", [i, pts, part])


def press(p, i, part, pts, touch):
    """True: it answers. None: it moves so much by itself that a machine cannot tell. A text: what is wrong"""
    for turn in (1, 2):  # words or numbers that change are proof; a picture that moves has to move twice, the loop could have done it once
        at = point(p, i, part, pts)
        if not at: return True if turn == 2 else None
        calm = sorted(moved(p, i, at, 5))[2]; at = point(p, i, part, pts) or at; t1 = p.evaluate(SEE, i); w1 = p.evaluate(WAVES, i)
        if touch: p.touchscreen.tap(*at)
        else: p.mouse.move(*at); p.mouse.down(); p.mouse.up()
        if p.evaluate(WAVES, i) > w1:  # a wave runs through the floor; the clock stands still during the press, so the press made it
            if not touch: p.mouse.move(1, 1)
            return True
        after = max(moved(p, i, at, 3)); said = p.evaluate(SEE, i) != t1
        if not touch: p.mouse.move(1, 1)
        if said: return True
        if after <= max(calm * 1.5, .15): return None if calm > 3 else f"{part} does not answer ({after:.2f} against {calm:.2f})"
        p.evaluate(GO, [i, 70])
    return True


def parts(p, i, touch):
    """finds every part that can be touched with a real pointer, then presses each one"""
    now = sample(p, i); p.evaluate(GO, [i, 1300]); rest = sample(p, i); bad, seen = [], []  # 26 seconds of its own time: whatever ran has ended
    if not (now or rest): return ["nothing on the 3D object can be touched (is something lying on top of the canvas?)"], []
    def go(part, pts):
        r = press(p, i, part, pts, touch); seen.append(part + (" (moves by itself, look yourself)" if r is None else ""))
        if isinstance(r, str): bad.append(r)
        p.evaluate(GO, [i, 1300])
    for part in sorted(rest, key=lambda k: (k in ("floor", "robot", "bot"), k)): go(part, rest[part])
    for part in [k for k in now if k not in rest]:  # a part that is only there after a button was pressed
        for k in range(p.evaluate("i=>{const s=document.querySelectorAll('.o3[data-object]')[i];return (s.closest('[data-o3]')||document.body).querySelectorAll('button[data-act]').length}", i)):
            p.evaluate("([i,k])=>{const s=document.querySelectorAll('.o3[data-object]')[i];(s.closest('[data-o3]')||document.body).querySelectorAll('button[data-act]')[k].click()}", [i, k]); p.wait_for_timeout(60); p.evaluate(GO, [i, 90]); again = sample(p, i)
            if part in again: go(part, again[part]); break
    return bad, seen


with chrome() as b:
    p = open_page(b, 1440, 900); n = p.evaluate("document.querySelectorAll('.o3[data-object]').length"); names, errs = [], []
    if not n: sys.exit(f"FAIL  no <div class=\"o3\" data-object=...> on {o.page}")
    for i in range(n):
        show(p, i); tag = f"object {i + 1}: " if n > 1 else ""; bad, done = [], 0
        for k in range(p.evaluate("i=>(document.querySelectorAll('.o3[data-object]')[i].closest('[data-o3]')||document.body).querySelectorAll('button[data-act]').length", i)):
            q = p.evaluate_handle("([i,k])=>(document.querySelectorAll('.o3[data-object]')[i].closest('[data-o3]')||document.body).querySelectorAll('button[data-act]')[k]", [i, k]).as_element()
            if not q.is_visible(): continue
            s0 = p.evaluate(SNAP, i); p.evaluate(GO, [i, 8]); calm = diff(p, i, s0); t0, s1 = p.evaluate(SEE, i), p.evaluate(SNAP, i); q.click(); p.wait_for_timeout(60); p.evaluate(GO, [i, 8]); done += 1; names.append(q.get_attribute("data-act"))
            if p.evaluate(SEE, i) == t0 and diff(p, i, s1) <= max(calm * 1.6, .08): bad.append(f"{tag}{q.inner_text()} does nothing")
            p.evaluate(GO, [i, 90])
        row(f"buttons{i + 1 if n > 1 else ''}", bad, f"{done} buttons answer")
        bad, seen = parts(p, i, False); row(f"mouse{i + 1 if n > 1 else ''}", [tag + x for x in bad], ", ".join(seen))
    errs += p.errs; p.context.close()

    if os.path.exists(os.path.join(o.folder, "frame.html")):
        bad, most = [], 0
        for i in range(n):
            for dark in (False, True):
                f = b.new_page(viewport={"width": 1200, "height": 750}); listen(f).add_init_script("window.__film=true"); f.goto(f"{url}/frame.html?k=plain&page={o.page}&i={i}{'&dark=1' if dark else ''}"); f.wait_for_function("window.ready", timeout=90000)
                for act in [None, *dict.fromkeys(names)]:
                    if act: f.evaluate("a=>{const [n,...r]=a.split(':');try{obj.act(n,...(r.length?[r.join(':')]:[]))}catch(e){}}", act)
                    f.evaluate(STEP, 45 if act else 10); f.evaluate(DRAW); x, li = colours(f.screenshot(), dark, f"{'dark' if dark else 'light'}, {'after ' + act if act else 'at rest'}"); bad += x; most = max(most, li)
                errs += [e for e in f.errs if "no act called" not in e]; f.close()
        row("colours", bad, "your own colours, only the ground was measured" if o.own_colours else f"signal green {most:.0%} at most, {GREEN:.0%} allowed")

    bad = []
    for w, h in ((390, 844), (768, 1024), (1440, 900)):
        p = open_page(b, w, h); show(p, 0); over = p.evaluate("document.documentElement.scrollWidth-innerWidth")
        if over > 0: bad.append(f"{w} px: {over} px too wide")
        if w == 390:
            p.evaluate("scrollTo(0,0)"); y = p.evaluate("()=>{const q=document.querySelector('[data-o3] button[data-act]');return q?q.getBoundingClientRect().bottom:0}")
            if y > h and os.path.exists(os.path.join(o.folder, "frame.html")): bad.append(f"the first button is {y - h:.0f} px below the first screen of a phone")
        errs += p.errs; p.context.close()
    row("page", bad + [f"script error: {e}" for e in dict.fromkeys(errs)], "390, 768 and 1440 px, no script error")

    if not o.quick:
        p = open_page(b, 390, 844, touch=True)
        for i in range(n): show(p, i); bad, seen = parts(p, i, True); row(f"finger{i + 1 if n > 1 else ''}", bad, ", ".join(seen))
        p.context.close(); p = open_page(b, 1440, 900, still=True); bad = []
        for i in range(n):
            show(p, i); s0 = p.evaluate(SEE, i); p.evaluate(GO, [i, 450])
            if p.evaluate(SEE, i) != s0: bad.append("the loop runs although the visitor asked for less motion")
            s1 = p.evaluate(SNAP, i); p.evaluate(GO, [i, 110]); m = diff(p, i, s1)
            if m > .02: bad.append(f"object {i + 1} still moves a little for them ({m:.2f}): hang every idle motion on the second argument of frame(dt, t), it stands still for these visitors")
        row("calm", bad, "nothing moves by itself"); p.context.close()

if not o.quick:
    with chrome(["--disable-3d-apis"]) as b:
        p = b.new_page(viewport={"width": 1440, "height": 900}); e2 = []; p.on("pageerror", lambda e: e2.append(str(e)[:200])); p.goto(f"{url}/{o.page}"); p.wait_for_timeout(2500)
        q = p.evaluate("()=>[...document.querySelectorAll('.o3[data-object]')].map(s=>{const i=s.querySelector('img');return !!(i&&i.naturalWidth&&getComputedStyle(i).opacity>0)})"); row("no 3D", [f"poster {i + 1} is missing (run outputs.py poster)" for i, v in enumerate(q) if not v] + e2, "the poster stays")

if not os.path.exists(os.path.join(o.folder, "frame.html")): finish()
src = open(os.path.join(o.folder, o.page), encoding="utf-8").read(); files = [f for f in glob.glob(os.path.join(o.folder, "**/*"), recursive=True) if os.path.isfile(f) and "/out/" not in f and not f.endswith((".txt", ".md")) and os.path.basename(f) != "frame.html"]
raw = sum(os.path.getsize(f) for f in files); zipped = sum(len(gzip.compress(open(f, "rb").read())) for f in files); row("weight", [f"{zipped / 1e3:.0f} KB compressed, keep it under 700"] if zipped > 700e3 else [], f"{zipped / 1e3:.0f} KB compressed, {raw / 1e3:.0f} KB on disk")
objs = {os.path.join(o.folder, x) for x in re.findall(r'data-object="([^"]+)"', src)}; bad = [f"long dash in {os.path.basename(f)}" for f in [os.path.join(o.folder, o.page), *objs] if "\u2014" in open(f, encoding="utf-8").read()]
bad += [f"setTimeout in {os.path.basename(f)}: use after(seconds, fn)" for f in objs if "easy.js" in open(f, encoding="utf-8").read() and "setTimeout" in open(f, encoding="utf-8").read()]; row("words", bad, "fine")
finish()
