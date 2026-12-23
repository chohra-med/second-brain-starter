"""_run.py: shared by the other scripts. A small web server for one folder and a browser that draws the object step by step."""
import contextlib, functools, http.server, json, os, re, sys, threading

CHROME = ("/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
ARGS = ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] + (["--use-angle=swiftshader"] if sys.platform.startswith("linux") else [])
STEP = "n=>{const s=Object.values(window.__stages)[0];try{for(let i=0;i<n;i++)s.step(.02,false)}catch(e){console.error('thrown: '+e.message)}}"  # the loop never runs by itself here: 0.02 seconds a step
DRAW = "()=>Object.values(window.__stages)[0].draw()"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()


def serve(folder, page="index.html"):
    folder = os.path.abspath(folder)
    if not os.path.exists(os.path.join(folder, page)): sys.exit(f"no {page} in {folder}")
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=folder))
    s.handle_error = lambda *a: None  # a browser that leaves a film half loaded is no error
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{s.server_port}"


@contextlib.contextmanager
def chrome(extra=()):
    try: from playwright.sync_api import sync_playwright
    except ImportError: sys.exit("NOT MEASURED: playwright is missing (pip install playwright)")
    with sync_playwright() as p:
        exe = next((x for x in CHROME if os.path.exists(x)), None)
        b = p.chromium.launch(**({"executable_path": exe} if exe else {}), args=[*ARGS, *extra])
        try: yield b
        finally: b.close()


def film_plan(folder):
    """length, acts and still moment from <script id="film"> in index.html"""
    m = re.search(r'id="film">(.*?)</script>', open(os.path.join(folder, "index.html"), encoding="utf-8").read(), re.S)
    d = {"seconds": 10, "do": "", "still": .3, "speed": 1}; d.update(json.loads(m.group(1)) if m else {}); return d


def acts(text):
    """'open@2.6,pad:3@4' -> [(2.6, 'open'), (4.0, 'pad:3')]"""
    return sorted((float(a.rsplit("@", 1)[1]), a.rsplit("@", 1)[0].strip()) for a in text.split(",") if "@" in a)


def play(page, until, plan=(), at=0.0):
    """steps the object from second `at` to second `until`, doing the acts on their second"""
    for t, a in [x for x in plan if at <= x[0] < until]:
        page.evaluate(STEP, round((t - at) / .02)); page.evaluate("a=>{const [n,...r]=a.split(':');obj.act(n,...(r.length?[r.join(':')]:[]))}", a); at = t
    page.evaluate(STEP, max(1, round((until - at) / .02))); return until


def listen(p):
    """collects what goes wrong on a page in p.errs"""
    p.errs = []; p.on("pageerror", lambda e: p.errs.append(str(e)[:300]))
    p.on("console", lambda m: p.errs.append(m.text[:300]) if m.type in ("error", "warning") and ("no act called" in m.text or m.text.startswith("thrown")) else None); return p


def frame(b, url, k="plain", size=(1200, 750), dark=False, clear=False, still=False, name=""):
    p = b.new_page(viewport={"width": size[0], "height": size[1]}, reduced_motion="reduce" if still else "no-preference")
    listen(p).add_init_script("window.__film=true")
    p.goto(f"{url}/frame.html?k={k}{'&dark=1' if dark else ''}{'&clear=1' if clear else ''}{'&name=' + name if name else ''}")
    try: p.wait_for_function("window.ready", timeout=90000)
    except Exception: sys.exit("the object did not start: " + ("; ".join(p.errs) or "no message"))
    return p
