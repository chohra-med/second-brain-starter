#!/usr/bin/env python3
"""selftest.py : does check.py still catch what it must catch? Plants known mistakes in copies of the template. Takes about five minutes.

Run it after every change to check.py, kit.js, easy.js or embed.js. It prints one line per mistake, then PASS or FAIL.
"""
import os, shutil, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); TEMPLATE = os.path.join(HERE, "..", "assets", "template")
OBJ, PAGE = "js/object.js", "index.html"; END = "    return { acts, tap:"
RUNS = [  # (mistakes planted together: (rule that has to fail, a word of its message, file, old text, new text), extra arguments)
    ([("buttons", "does nothing", PAGE, 'data-act="knock"', 'data-act="nothing"'),
      ("colours", "orange", OBJ, "M.lime, key)", "new THREE.MeshBasicMaterial({ color: '#FF9A1F' }), key)"),
      ("words", "setTimeout", OBJ, END, "    setTimeout(() => {}, 1);\n" + END),
      ("words", "long dash", PAGE, "Short words, no", "Short words \u2014 no")], ["--quick"]),
    ([("mouse", "lying on top", PAGE, '</div>\n</div></section>', '<div style="position:absolute;inset:0;z-index:9;pointer-events:auto"></div></div>\n</div></section>'),
      ("colours", "signal green", OBJ, END, "    mesh(box(9, .1, 9, .04), new THREE.MeshBasicMaterial({ color: C.lime, toneMapped: false }), scene, 0, .1, 0);\n" + END),
      ("page", "too wide", PAGE, "<main>", '<main><div style="width:1500px;height:1px"></div>')], ["--quick"]),
    ([("calm", "loop runs", OBJ, "if (open || still()) return;", "if (open) return;"),
      ("calm", "still moves a little", "js/kit.js", "if (calm.matches) { t = 0; blink = 3; } ", ""),
      ("calm", "still moves a little", "js/kit.js", "reduce.matches ? 0 : stage.t", "stage.t"),  # one mistake, two places
      ("no 3D", "missing", PAGE, 'src="img/poster.webp"', 'src="img/gone.webp"'),
      ("page", "script error", OBJ, "    loop(dt); lid", "    loop(dt); if (t > .05 && !window.once) { window.once = 1; throw new Error('planted'); } lid")], [])]


def main():
    ok = True
    for mistakes, extra in RUNS:
        with tempfile.TemporaryDirectory() as tmp:
            d = os.path.join(tmp, "x"); shutil.copytree(TEMPLATE, d, ignore=shutil.ignore_patterns("out"))
            for rule, word, f, old, new in mistakes:
                p = os.path.join(d, f); s = open(p, encoding="utf-8").read()
                if s.count(old) != 1: print(f"FAIL  cannot plant '{rule}: {word}', the template changed"); ok = False; continue
                open(p, "w", encoding="utf-8").write(s.replace(old, new))
            out = subprocess.run([sys.executable, os.path.join(HERE, "check.py"), d, *extra], capture_output=True, text=True); lines = out.stdout.splitlines()
            for rule, word in dict.fromkeys(m[:2] for m in mistakes):
                hit = any(l.startswith("FAIL  " + rule) and word in l for l in lines); ok &= hit; print(f"{'caught' if hit else 'MISSED'}  {rule}: {word}", flush=True)
            if out.returncode == 0: print("FAIL  check.py said PASS"); ok = False
            if "MISSED" in "".join(f"{'caught' if any(l.startswith('FAIL  ' + r) and w in l for l in lines) else 'MISSED'}" for r, w, *_ in mistakes): print(out.stdout[-1500:], out.stderr[-1500:])
    with tempfile.TemporaryDirectory() as tmp:  # a change after the check: --fresh has to see it
        d = os.path.join(tmp, "x"); shutil.copytree(TEMPLATE, d, ignore=shutil.ignore_patterns("out")); run = lambda *a: subprocess.run([sys.executable, os.path.join(HERE, "check.py"), d, *a], capture_output=True, text=True)
        never, full, same = run("--fresh").returncode, run().returncode, run("--fresh").returncode; open(os.path.join(d, "js", "embed.css"), "a").write("\n.o3{width:120%}"); late = run("--fresh"); hit = never == 1 and full == 0 and same == 0 and late.returncode == 1 and "embed.css" in late.stdout; ok &= hit
        print(f"{'caught' if hit else 'MISSED'}  fresh: changed after the check" + ("" if hit else f" ({never}, {full}, {same}, {late.stdout.strip()})"), flush=True)
    print("PASS" if ok else "FAIL"); return 0 if ok else 1


sys.exit(main())
