#!/usr/bin/env python3
"""new.py <new folder> [--from box] [--title "The box that says"] [--accent "do not open."] [--line "..."] [--name "Product"] [--link URL]

Copies the template into a new folder. After that you change one script, js/object.js, and the words in index.html.
--from  box      the starter: a box, your product jumps out (short and commented, the best start for something new)
        button   a machine with a guard that opens when three checks passed
        house    a house: a ticket goes down the chimney and stops at the door
        brain    3,100 small parts that fall apart and come back
"""
import argparse, html, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(HERE, "..", "assets")
a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); a.add_argument("folder"); a.add_argument("--from", dest="base", default="box", choices=["box", "button", "house", "brain"])
for k in ("title", "accent", "line", "name", "link"): a.add_argument("--" + k)
o = a.parse_args()
if os.path.exists(o.folder) and os.listdir(o.folder): sys.exit(f"{o.folder} is not empty, nothing was written")
shutil.copytree(os.path.join(A, "template"), o.folder, dirs_exist_ok=True, ignore=shutil.ignore_patterns("out", "poster.webp")); os.makedirs(os.path.join(o.folder, "img"), exist_ok=True)
f = os.path.join(o.folder, "index.html"); s = open(f, encoding="utf-8").read()
if o.base != "box":
    x = open(os.path.join(A, "examples", o.base + ".html"), encoding="utf-8").read(); title, film = re.search(r"title: (.*?) -->", x).group(1), re.search(r"film: (.*?) -->", x).group(1)
    s = re.sub(r"(<!-- CHANGE -->\n).*?(  <!-- END -->)", lambda m: m.group(1) + x.split("-->\n", 2)[2] + m.group(2), s, flags=re.S); s = re.sub(r'(id="film">).*?(</script>)', lambda m: m.group(1) + film + m.group(2), s); s = re.sub(r"<title>.*?</title>", lambda m: f"<title>{title}</title>", s)
    shutil.copy(os.path.join(A, "examples", o.base + ".js"), os.path.join(o.folder, "js", "object.js"))
    if o.base == "brain": shutil.copy(os.path.join(A, "examples", "gyri.js"), os.path.join(o.folder, "js"))
    os.remove(os.path.join(o.folder, "js", "easy.js"))  # the examples were written before easy.js and do without it
e = html.escape
if o.title or o.accent:
    s = re.sub(r"<h1>.*?</h1>", lambda m: f"<h1>{e(o.title or '')} <i>{e(o.accent or '')}</i></h1>", s, count=1, flags=re.S); s = re.sub(r"<title>.*?</title>", lambda m: f"<title>{e(' '.join(filter(None, (o.title, o.accent))).rstrip('.'))}</title>", s)
if o.line: s = re.sub(r'(<p class="sub">).*?(</p>)', lambda m: m.group(1) + e(o.line) + m.group(2), s, count=1, flags=re.S); s = re.sub(r'(name="description" content=")[^"]*', lambda m: m.group(1) + e(o.line), s)
if o.name: s = re.sub(r"(<span data-name>).*?(</span>)", lambda m: m.group(1) + e(o.name) + m.group(2), s)
if o.link: s = re.sub(r'(<p class="foot"><a href=")[^"]*', lambda m: m.group(1) + e(o.link), s)
open(f, "w", encoding="utf-8").write(s)
print(f"""{o.folder} is ready, started from {o.base}.
1. change  {os.path.join(o.folder, 'js/object.js')}  and the words in  index.html
2. look    python3 {os.path.join(HERE, 'look.py')} {o.folder} --at 0.3,2.8,4.5
3. poster  python3 {os.path.join(HERE, 'outputs.py')} {o.folder} poster
4. check   python3 {os.path.join(HERE, 'check.py')} {o.folder}""")
