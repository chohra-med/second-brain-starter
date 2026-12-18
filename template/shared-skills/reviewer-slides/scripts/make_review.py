#!/usr/bin/env python3
"""make_review.py: build a local review page for a slide deck (reviewer-slides skill).

usage:
  python3 -I make_review.py --deck <deck.html | deck.pdf> --out <folder>
         [--title "Two to four words"] [--checks <file, one check per line>]
         [--kit <page kit folder>] [--theme theme-sample.css] [--copy-check <script>] [--jobs 4] [--scale 1.25]
         [--base-deck <the deck as the person reviewed it> [--base-map "5=7,8=10"]] [--fresh]

What it does, all on this machine, with no network request:
  1. Reads the slides. An HTML deck must speak the deck engine message {deck: 'go', i, step}
     (slides are <section class="slide">, clicks are [data-step], notes are .notes).
     A PDF is read page by page (no clicks, no notes).
  2. Captures every click state of every slide with headless Chrome into <out>/shots, and, for each slide
     that changed since the reviewed deck, one picture of the version before (its last click), shown folded.
  3. Writes <out>/slide-review.html with the page kit of the astryx-pages skill. The default kit is the sibling
     skill folder ../astryx-pages/kit, found from this script's own location; --kit names another. The default
     theme is the kit's theme-sample.css; --theme names another (a path, or a file name inside the kit).
  4. Runs the checks and prints PASS or FAIL for each. The copy check runs only when --copy-check names a script
     that exists (it is called as: python3 -I <script> <page>, and a line that starts with FAIL fails the check);
     without one the build prints a NOT CHECKED line and does not fail.

Files it keeps beside the page, so answers and talk follow each slide across rebuilds:
  versions.json      every build's slide list (number, id, title, fingerprint); written by this script.
  base.json          the deck as the person reviewed it, each slide matched to a slide now. Made again
                     each time --base-deck is given; --base-map (only with --base-deck) fixes matches by
                     number (reviewed number = number now).
  decks/             a copy of the HTML deck of each build (the 6 newest). The page the person reviews
                     was built from one of them: pass that copy as --base-deck on the first build after
                     their review, so "new" and "changed" are measured against what they saw.
  conversation.json  one thread per slide id: the person's comments and the agent's answers. The agent
                     writes it by hand after each review; this script only reads and checks it.
                     Its "choices" list holds the decisions the person makes first, shown at the top.
A slide's id is a short name made from its first title. It stays the same when the content or the title
changes, as long as one of the two is the same as in the build before.
"""
import argparse
import concurrent.futures as cf
import datetime as dt
import hashlib
import html
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
from html.parser import HTMLParser

HERE = pathlib.Path(__file__).resolve().parent
SKILL = HERE.parent
ASSETS = SKILL / 'assets'
DEFAULT_KIT = SKILL.parent / 'astryx-pages' / 'kit'  # the sibling skill, wherever the skills folder lives
DEFAULT_THEME = 'theme-sample.css'
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
DEFAULT_CHECKS = [
    'The point is clear in one look',
    'Text is readable from the back of the room',
    'Diagram and labels are correct',
    'Clicks appear in the right order',
    'Notes match what I will say',
    'Nothing confidential on the slide',
]
SHOT_RE = re.compile(r'^(s\d+-k\d+|b\d+-k\d+|p\d+)\.(jpg|png)$')


def slugify(title):
    s = re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-')
    return s[:60].strip('-') or 'slide'


def read_json(path, default):
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return default


def read_page_data(page):
    """The slide data of an earlier build of the page, or None."""
    try:
        src = page.read_text(encoding='utf-8')
    except OSError:
        return None
    m = re.search(r'<script type="application/json" id="rs-data">(.*?)</script>', src, flags=re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(1).replace('<\\/', '</').replace('<\\!--', '<!--'))
    except ValueError:
        return None


def give_ids(items):
    """Ids from titles for a slide list that has none (an old build or the reviewed deck)."""
    used = set()
    for it in items:
        if it.get('id'):
            used.add(it['id'])
    for it in items:
        if not it.get('id'):
            base, k = slugify(it['title']), 2
            cand = base
            while cand in used:
                cand, k = '%s-%d' % (base, k), k + 1
            it['id'] = cand
            used.add(cand)


def assign_ids(slides, prev):
    """A slide keeps its id from the build before when its content or its title is the same there."""
    by_fp = {p['fp']: p['id'] for p in prev}
    by_title = {}
    for p in prev:
        by_title.setdefault(p['title'], p['id'])
    used = set()
    for sl in slides:  # first pass: ids carried forward
        cand = by_fp.get(sl['fp']) or by_title.get(sl['title'])
        if cand and cand not in used:
            sl['id'] = cand
            used.add(cand)
    for sl in slides:  # second pass: new slides get a new id
        if not sl.get('id'):
            base, k = slugify(sl['title']), 2
            cand = base
            while cand in used:
                cand, k = '%s-%d' % (base, k), k + 1
            sl['id'] = cand
            used.add(cand)


def match_base(base, slides, overrides):
    """Point each slide of the reviewed deck at a slide now: override, same id, same content, same title."""
    by_n = {s['n']: s for s in slides}
    by_id = {s['id']: s for s in slides}
    by_fp = {s['fp']: s for s in slides}
    by_title = {}
    for s in slides:
        by_title.setdefault(s['title'], s)
    for b in base:
        t = None
        if b['n'] in overrides:
            t = by_n.get(overrides[b['n']])
        elif b.get('id') in by_id:
            t = by_id[b['id']]
        elif b['fp'] in by_fp:
            t = by_fp[b['fp']]
        elif b['title'] in by_title:
            t = by_title[b['title']]
        b['id'] = t['id'] if t else None


def check_talk(talk, ids, titles):
    """conversation.json: {threads: {id: {title, state, entries: [{who, at, text}]}}}. Returns (threads, orphans, errors)."""
    threads, orphans, errors = {}, [], []
    if not isinstance(talk, dict) or not isinstance(talk.get('threads'), dict):
        return threads, orphans, ['conversation.json needs {"threads": {<slide id>: {"title", "state", "entries": [...]}}}']
    for tid, th in talk.get('threads', {}).items():
        if not isinstance(th, dict) or not isinstance(th.get('entries'), list):
            errors.append('thread %s has no entries list' % tid)
            continue
        state = th.get('state', 'open')
        if state not in ('open', 'closed'):
            errors.append('thread %s state must be open or closed' % tid)
            state = 'open'
        entries = []
        for e in th['entries']:
            if not isinstance(e, dict) or e.get('who') not in ('you', 'ai') or not str(e.get('text', '')).strip() \
                    or not re.match(r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$', str(e.get('at', ''))):
                errors.append('thread %s has an entry without who (you or ai), at (YYYY-MM-DD HH:MM) and text' % tid)
                continue
            if e.get('kind') not in (None, 'fix', 'question'):
                errors.append('thread %s: kind is "fix" (the default for an answer) or "question"' % tid)
            entries.append({'who': e['who'], 'at': e['at'], 'text': str(e['text']).strip(),
                            'via': str(e.get('via', ''))[:160],
                            'kind': 'question' if e.get('kind') == 'question' else ''})
        one = {'state': state, 'entries': entries, 'title': str(th.get('title', ''))[:120]}
        if tid in ids or tid == '_deck':
            threads[tid] = one
        else:
            one['id'] = tid
            orphans.append(one)
    return threads, orphans, errors


def check_choices(talk, ids, out, base):
    """conversation.json "choices": the decisions the person makes first, at the top of the page.
    Returns (open choices for the page, how many are decided, errors). A slide option must name a slide id of this
    deck; a picture option is copied into <out>/shots/choices/."""
    raw = talk.get('choices') if isinstance(talk, dict) else None
    if raw in (None, []):
        return [], 0, []
    if not isinstance(raw, list):
        return [], 0, ['choices must be a list']
    errors, opened, decided, seen = [], [], 0, set()
    pics = out / 'shots' / 'choices'
    if pics.is_dir():
        shutil.rmtree(pics)  # only pictures this script copied there
    for c in raw:
        if not isinstance(c, dict) or not re.match(r'^[a-z0-9][a-z0-9-]{0,59}$', str(c.get('id', ''))):
            errors.append('a choice needs an id made of a-z, 0-9 and -')
            continue
        cid = c['id']
        if cid in seen:
            errors.append('choice %s appears twice' % cid)
            continue
        seen.add(cid)
        if not str(c.get('title', '')).strip() or not str(c.get('question', '')).strip():
            errors.append('choice %s needs a title and a question' % cid)
        opts, keys = [], set()
        for o in c.get('options') or []:
            if not isinstance(o, dict) or not str(o.get('key', '')).strip() or not str(o.get('label', '')).strip():
                errors.append('choice %s: each option needs a key and a label' % cid)
                continue
            k = str(o['key']).strip()[:20]
            if k in keys:
                errors.append('choice %s: option key %s appears twice' % (cid, k))
                continue
            keys.add(k)
            one = {'key': k, 'label': str(o['label']).strip()[:80], 'note': str(o.get('note', '')).strip()[:400]}
            if o.get('slide'):
                if o['slide'] not in ids:
                    errors.append('choice %s option %s: no slide with id %s in this deck' % (cid, k, o['slide']))
                else:
                    one['slide'] = str(o['slide'])
            elif o.get('image'):
                src = pathlib.Path(str(o['image'])).expanduser()
                if not src.is_absolute():
                    src = base / src
                ext = src.suffix.lower()
                if not src.is_file() or ext not in ('.png', '.jpg', '.jpeg', '.webp', '.gif'):
                    errors.append('choice %s option %s: no picture (png, jpg, webp or gif) at %s' % (cid, k, src))
                else:
                    pics.mkdir(parents=True, exist_ok=True)
                    name = '%s-%s%s' % (cid, re.sub(r'[^A-Za-z0-9-]+', '-', k), ext)
                    shutil.copy2(src, pics / name)
                    one['image'] = 'shots/choices/' + name
            opts.append(one)
        free = bool(c.get('free'))
        if not opts and not free:
            errors.append('choice %s has no options (add options or "free": true)' % cid)
        rec = str(c.get('recommended') or '')
        if rec and rec not in keys:
            errors.append('choice %s: recommended %s is not one of its option keys' % (cid, rec))
        d = c.get('decided')
        if d:
            if not isinstance(d, dict) or not re.match(r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$', str(d.get('at', ''))) \
                    or not (str(d.get('key', '')) in keys or str(d.get('text', '')).strip()):
                errors.append('choice %s: decided needs at (YYYY-MM-DD HH:MM) and the key of one of its options, '
                              'or a text' % cid)
            decided += 1
            continue
        opened.append({'id': cid, 'title': str(c.get('title', '')).strip()[:120],
                       'question': str(c.get('question', '')).strip()[:400],
                       'recommended': rec, 'free': free, 'options': opts})
    return opened, decided, errors


def fail(msg):
    print('FAIL ' + msg)
    sys.exit(1)


# ---------- reading the deck ----------
def text_of(fragment):
    """Plain paragraphs from an HTML fragment (notes are data, shown as text only)."""
    parts = re.split(r'</p\s*>|<br\s*/?>|</li\s*>|\n\s*\n', fragment, flags=re.I)
    out = []
    for p in parts:
        t = html.unescape(re.sub(r'<[^>]+>', ' ', p))
        t = re.sub(r'\s+', ' ', t).strip()
        if t:
            out.append(t)
    return out


def slide_chunks(src):
    starts = [m.start() for m in re.finditer(r'<section\b[^>]*\bclass="[^"]*\bslide\b[^"]*"', src)]
    chunks = []
    for a in starts:
        depth, end = 0, len(src)
        for m in re.finditer(r'<section\b|</section\s*>', src[a:]):
            depth += -1 if m.group(0).startswith('</') else 1
            if depth == 0:
                end = a + m.end()
                break
        chunks.append(src[a:end])
    return chunks


def content_fp(ch, n):
    """Fingerprint of what a slide shows, without its page number, so a slide that only moved keeps it.
    The page number is the last text node that is the slide's position: 5, 05, 5 / 41 or 5 of 41."""
    hits = list(re.finditer(r'>\s*0*%d(?:\s*(?:/|of)\s*\d+)?\s*<' % n, ch))
    if hits:
        ch = ch[:hits[-1].start()] + '><' + ch[hits[-1].end():]
    return hashlib.sha1(ch.encode('utf-8')).hexdigest()[:12]


def parse_html_deck(path):
    src = path.read_text(encoding='utf-8', errors='replace')
    if not re.search(r"deck\s*===?\s*['\"]go['\"]|deck:\s*['\"]go['\"]", src):
        fail('this HTML deck does not answer the {deck: "go"} message, so its clicks cannot be captured. '
             'Export it to PDF and run again with --deck <file.pdf>.')
    slides = []
    for n, ch in enumerate(slide_chunks(src), 1):
        tag = ch[:ch.find('>') + 1]
        t = re.search(r'data-title="([^"]*)"', tag)
        title = html.unescape(t.group(1)) if t else ''
        if not title:
            h = re.search(r'<h[12][^>]*>(.*?)</h[12]>', ch, flags=re.S | re.I)
            title = ' '.join(text_of(h.group(1))) if h else 'Slide %d' % n
        m = re.search(r'data-min="([0-9.]+)"', tag)
        steps = [int(x) for x in re.findall(r'data-step="(\d+)"', ch)]
        notes = []
        nm = re.search(r'<(aside|div)\b[^>]*\bclass="[^"]*\bnotes\b[^"]*"[^>]*>(.*?)</\1>', ch, flags=re.S | re.I)
        if nm:
            notes = text_of(nm.group(2))
        slides.append({
            'n': n, 'title': title, 'min': float(m.group(1)) if m else 0,
            'steps': max(steps) if steps else 0, 'notes': notes,
            'fp': content_fp(ch, n),
            'fp0': hashlib.sha1(ch.encode('utf-8')).hexdigest()[:12],  # the older kind, page number included
        })
    if not slides:
        fail('no <section class="slide"> found in the deck.')
    return slides


# ---------- capturing ----------
def chrome_shot(url, png, scale, budget):
    with tempfile.TemporaryDirectory(prefix='rs-chrome-') as prof:
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
                        '--hide-scrollbars', '--allow-file-access-from-files', '--user-data-dir=' + prof,
                        '--window-size=1280,720', '--force-device-scale-factor=%s' % scale,
                        '--virtual-time-budget=%d' % budget, '--screenshot=' + str(png), url],
                       capture_output=True, text=True, timeout=120)
    return png.exists() and png.stat().st_size > 4000


def to_jpeg(png, jpg):
    if shutil.which('sips'):
        r = subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '80', str(png), '--out', str(jpg)],
                           capture_output=True, text=True)
        if r.returncode == 0 and jpg.exists():
            png.unlink()
            return jpg
    return png


def capture_html(deck, slides, shots, jobs, scale):
    harness = (ASSETS / 'shoot.html').as_uri()
    deck_uri = urllib.parse.quote(deck.as_uri(), safe='')
    tasks = []
    for sl in slides:
        sl['shots'] = []
        for k in range(sl['steps'] + 1):
            name = 's%02d-k%d' % (sl['n'], k)
            sl['shots'].append(name)
            tasks.append((sl['n'], k, name))

    def run(t):
        n, k, name = t
        png = shots / (name + '.png')
        url = '%s?i=%d&k=%d&deck=%s' % (harness, n - 1, k, deck_uri)
        ok = chrome_shot(url, png, scale, 3000) or chrome_shot(url, png, scale, 8000)
        return name, (to_jpeg(png, shots / (name + '.jpg')) if ok else None)

    done = {}
    with cf.ThreadPoolExecutor(max_workers=jobs) as ex:
        for name, f in ex.map(run, tasks):
            done[name] = f
    missing = [n for n, f in done.items() if f is None]
    if missing:
        fail('Chrome made no image for: ' + ', '.join(missing))
    for sl in slides:
        sl['shots'] = ['shots/' + done[name].name for name in sl['shots']]
    return len(tasks)


def capture_before(bdeck, items, shots, jobs, scale):
    """The version before: the last click state of each changed slide in the deck the person reviewed.
    items: [(reviewed slide number, its last step)]. Returns {reviewed number: 'shots/<file>'}; a miss is left out."""
    harness = (ASSETS / 'shoot.html').as_uri()
    deck_uri = urllib.parse.quote(bdeck.as_uri(), safe='')

    def run(t):
        n, k = t
        name = 'b%02d-k%d' % (n, k)
        png = shots / (name + '.png')
        url = '%s?i=%d&k=%d&deck=%s' % (harness, n - 1, k, deck_uri)
        ok = chrome_shot(url, png, scale, 3000) or chrome_shot(url, png, scale, 8000)
        return n, (to_jpeg(png, shots / (name + '.jpg')) if ok else None)

    out = {}
    with cf.ThreadPoolExecutor(max_workers=jobs) as ex:
        for n, f in ex.map(run, items):
            if f is not None:
                out[n] = 'shots/' + f.name
    return out


def capture_pdf(pdf, shots):
    swift = shutil.which('swift')
    if not swift:
        fail('swift is missing, so the PDF pages cannot be drawn.')
    r = subprocess.run([swift, str(HERE / 'pdf_pages.swift'), str(pdf), str(shots)], capture_output=True, text=True, timeout=600)
    pages = sorted(shots.glob('p*.png'))
    if r.returncode != 0 or not pages:
        fail('the PDF pages were not drawn: ' + (r.stderr.strip()[-300:] or 'no output'))
    slides = []
    for n, png in enumerate(pages, 1):
        f = to_jpeg(png, png.with_suffix('.jpg'))
        slides.append({'n': n, 'title': 'Page %d' % n, 'min': 0, 'steps': 0, 'notes': [],
                       'fp': hashlib.sha1(f.read_bytes()).hexdigest()[:12], 'shots': ['shots/' + f.name]})
    return slides


# ---------- checks ----------
class TagCheck(HTMLParser):
    VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
            'path', 'circle', 'rect', 'use', 'line', 'polyline', 'polygon', 'ellipse', 'stop'}

    def __init__(self):
        super().__init__()
        self.stack, self.errors = [], []

    def handle_starttag(self, t, a):
        if t not in self.VOID:
            self.stack.append(t)

    def handle_endtag(self, t):
        if t in self.VOID:
            return
        if self.stack and self.stack[-1] == t:
            self.stack.pop()
        else:
            self.errors.append((t, self.getpos()))


def dropped_lines(dropped, orphan_threads):
    """Reviewed slides that match no slide now. A WARN only when a conversation thread is about the slide (its
    answers move to "no slide now"); otherwise a NOTE, because the person dropped it. Returns (warn, notes)."""
    warn, notes = [], []
    for b in dropped:
        sid = slugify(b['title'])
        if any(t['id'] == sid or t['id'].startswith(sid + '-') or t['title'] == b['title'] for t in orphan_threads):
            warn.append('reviewed slide %d (%s) matches no slide now; its answers show under "no slide now"' % (b['n'], b['title']))
        else:
            notes.append('reviewed slide %d (%s) is no longer in the deck and nothing in the conversation is about it. '
                         'Nothing to do.' % (b['n'], b['title']))
    return warn, notes


def copy_check(page, script):
    """The optional copy check. Returns (result, None) when the script ran, or (None, why) when it could not:
    no script given, or none at that path. A check that cannot run is NOT CHECKED, never a failure."""
    if not script:
        return None, 'copy check: no copy-check script was given (pass --copy-check <script>)'
    cc = pathlib.Path(script).expanduser().resolve()
    if not cc.is_file():
        return None, 'copy check: no script at %s' % cc
    r = subprocess.run([sys.executable, '-I', str(cc), str(page)], capture_output=True, text=True)
    bad = [l for l in r.stdout.splitlines() if l.startswith('FAIL')]
    return ('copy check', r.returncode == 0 and not bad, ' | '.join(bad)[-300:]), None


def main():
    ap = argparse.ArgumentParser(description='Build a local review page for a slide deck.')
    ap.add_argument('--deck', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--title')
    ap.add_argument('--checks')
    ap.add_argument('--kit', default=str(DEFAULT_KIT), help='the page kit folder (default: ../astryx-pages/kit beside this skill)')
    ap.add_argument('--theme', default=DEFAULT_THEME, help='a theme file: a path, or a name inside the kit (default: %(default)s)')
    ap.add_argument('--copy-check', help='optional script that checks the page text; without it the copy check is NOT CHECKED')
    ap.add_argument('--jobs', type=int, default=4)
    ap.add_argument('--scale', default='1.25')
    ap.add_argument('--base-deck')
    ap.add_argument('--base-map', default='')
    ap.add_argument('--fresh', action='store_true',
                    help='clean start: the page clears the statuses, ticks and marks saved in the browser, once')
    a = ap.parse_args()

    deck = pathlib.Path(a.deck).expanduser().resolve()
    out = pathlib.Path(a.out).expanduser().resolve()
    kit = pathlib.Path(a.kit).expanduser().resolve()
    if not deck.is_file():
        fail('no deck at %s' % deck)
    if not (kit / 'build-page.mjs').is_file():
        fail('no page kit at %s (install the astryx-pages skill beside this one, or pass --kit)' % kit)
    theme = pathlib.Path(a.theme).expanduser()
    if theme.is_file():
        theme_arg = str(theme.resolve())  # a path the caller gave
    elif (kit / a.theme).is_file():
        theme_arg = a.theme  # a name inside the kit
    else:
        fail('no theme at %s or in the kit (pass --theme)' % a.theme)
    if deck.suffix.lower() == '.html' and not os.path.exists(CHROME):
        fail('Google Chrome is missing at %s' % CHROME)
    checks = DEFAULT_CHECKS
    if a.checks:
        checks = [l.strip() for l in pathlib.Path(a.checks).read_text(encoding='utf-8').splitlines() if l.strip()]

    shots = out / 'shots'
    shots.mkdir(parents=True, exist_ok=True)
    for f in shots.iterdir():  # only images this script made before
        if SHOT_RE.match(f.name):
            f.unlink()

    if deck.suffix.lower() == '.pdf':
        slides = capture_pdf(deck, shots)
        live, states = None, len(slides)
    else:
        slides = parse_html_deck(deck)
        states = capture_html(deck, slides, shots, max(1, a.jobs), a.scale)
        rel = os.path.relpath(deck, out).split(os.sep)
        live = '/'.join(urllib.parse.quote(p) for p in rel)

    warn, notes, dropped = [], [], []
    page = out / 'slide-review.html'
    vfile, bfile, tfile = out / 'versions.json', out / 'base.json', out / 'conversation.json'
    versions = read_json(vfile, [])
    if not isinstance(versions, list):
        versions = []
    if not versions:  # first build with ids: start the history from the page built before, if any
        old = read_page_data(page)
        if old and isinstance(old.get('slides'), list):
            prev = [{'n': s['n'], 'title': s['title'], 'fp': s['fp'], 'id': s.get('id')} for s in old['slides']]
            give_ids(prev)
            versions.append({'built': old.get('built', '?'), 'deck': old.get('deck', {}).get('path', ''), 'slides': prev})
    assign_ids(slides, versions[-1]['slides'] if versions else [])

    overrides = {}
    for part in filter(None, (x.strip() for x in a.base_map.split(','))):
        m = re.match(r'^(\d+)=(\d+)$', part)
        if not m:
            fail('--base-map wants pairs like 5=7 (reviewed number = number now), got "%s"' % part)
        overrides[int(m.group(1))] = int(m.group(2))
    if a.base_deck:
        bdeck = pathlib.Path(a.base_deck).expanduser().resolve()
        if bdeck.suffix.lower() != '.html' or not bdeck.is_file():
            fail('--base-deck must be the HTML deck the person reviewed, found nothing at %s' % bdeck)
        base = {'deck': str(bdeck), 'made': dt.datetime.now().strftime('%Y-%m-%d %H:%M'),
                'slides': [{'n': s['n'], 'title': s['title'], 'fp': s['fp']} for s in parse_html_deck(bdeck)]}
    else:
        base = read_json(bfile, None)
        if overrides:
            warn.append('--base-map is ignored without --base-deck: give the reviewed deck too')
        overrides = {}
    if base and not a.base_deck:  # base.json of an earlier build: measure its slides the way this build does
        bp = pathlib.Path(base.get('deck') or '')
        if bp.suffix.lower() == '.html' and bp.is_file():
            fresh = {s['n']: s['fp'] for s in parse_html_deck(bp)}
            for b in base['slides']:
                b['fp'] = fresh.get(b['n'], b['fp'])
    if base:
        match_base(base['slides'], slides, overrides)
        bfile.write_text(json.dumps(base, ensure_ascii=False, indent=1), encoding='utf-8')
        dropped = [b for b in base['slides'] if not b['id']]
    by_base = {}
    for b in (base or {}).get('slides', []):
        if b['id'] and b['id'] not in by_base:
            by_base[b['id']] = b
    for sl in slides:
        b = by_base.get(sl['id'])
        sl['base'] = {'n': b['n'], 'fp': b['fp'], 'title': b['title']} if b else None
        sl['before'] = None

    # the version before: one picture (its last click) of each changed slide, as the person reviewed it
    bpath = pathlib.Path(base['deck']) if base and base.get('deck') else None
    if bpath and live and bpath.suffix.lower() == '.html' and bpath.is_file():
        bsteps = {s['n']: s['steps'] for s in parse_html_deck(bpath)}
        todo = [sl for sl in slides if sl['base'] and sl['base']['fp'] != sl['fp'] and sl['base']['n'] in bsteps]
        got = capture_before(bpath, [(sl['base']['n'], bsteps[sl['base']['n']]) for sl in todo], shots,
                             max(1, a.jobs), a.scale)
        m = re.match(r'^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})$', bpath.stem)
        label = ('%d %s %s:%s' % (int(m.group(3)), ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep',
                                                      'Oct', 'Nov', 'Dec'][int(m.group(2)) - 1], m.group(4), m.group(5))
                 if m else '')
        for sl in todo:
            shot = got.get(sl['base']['n'])
            if shot:
                sl['before'] = {'n': sl['base']['n'], 'shot': shot, 'label': label}
            else:
                warn.append('slide %d: no picture of the version before' % sl['n'])

    # every fingerprint seen before, pointed at the slide id it belongs to now (moves saved answers)
    ids = {s['id'] for s in slides}
    title_now = {s['title']: s['id'] for s in slides}
    known = {}
    for v in versions:
        for p in v['slides']:
            to = p['id'] if p['id'] in ids else title_now.get(p['title'])
            if to:
                known.setdefault(p['fp'], to)
    for b in (base or {}).get('slides', []):
        if b['id']:
            known[b['fp']] = b['id']
    for s in slides:
        known[s['fp']] = s['id']
    # fingerprints of the older kind (page number included) -> what the slide shows; keeps "I have seen it"
    # marks and review files from older pages working
    fpmap = {}
    for dk in sorted((out / 'decks').glob('????-??-??-????.html')) if (out / 'decks').is_dir() else []:
        for s in parse_html_deck(dk):
            fpmap[s['fp0']] = s['fp']
    for s in slides:
        if s.get('fp0'):
            fpmap[s['fp0']] = s['fp']

    talk = read_json(tfile, None) if tfile.exists() else {'threads': {}}
    if talk is None:
        fail('conversation.json is not valid JSON: %s' % tfile)
    threads, orphan_threads, terr = check_talk(talk, ids, title_now)
    choices, ndecided, cerr = check_choices(talk, ids, out, tfile.parent)
    terr = terr + cerr
    for t in orphan_threads:
        warn.append('conversation thread "%s" matches no slide now; it shows under "no slide now"' % t['id'])
    drop_warn, drop_notes = dropped_lines(dropped, orphan_threads)
    warn += drop_warn
    notes += drop_notes

    # same image twice in a row usually means a click was not captured
    for sl in slides:
        hs = [hashlib.sha1((out / s).read_bytes()).hexdigest() for s in sl['shots']]
        for k in range(1, len(hs)):
            if hs[k] == hs[k - 1]:
                warn.append('slide %d click %d looks the same as the state before' % (sl['n'], k))

    now = dt.datetime.now()
    # clean start: a new stamp clears what the browser saved before it; later builds keep the stamp
    ffile = out / 'fresh.json'
    fresh_new = now.strftime('%Y-%m-%d %H:%M:%S') if a.fresh else None  # written to fresh.json only when the build passes
    fresh = fresh_new or read_json(ffile, {}).get('fresh')
    stem = deck.stem
    slug = re.sub(r'[^a-z0-9]+', '-', stem.lower()).strip('-') or 'deck'
    title = a.title or (stem + ' slide review')
    data = {
        'deck': {'name': stem, 'path': str(deck), 'id': hashlib.sha1(str(deck).encode()).hexdigest()[:12],
                 'slug': slug, 'live': live},
        'built': now.strftime('%Y-%m-%d %H:%M'), 'checks': checks, 'slides': slides,
        'base': {'made': base['made'], 'count': len(base['slides'])} if base else None,
        'v1': {str(b['n']): b['id'] for b in (base or {}).get('slides', []) if b['id']},
        'v1titles': {str(b['n']): b['title'] for b in (base or {}).get('slides', [])},
        'known': known, 'fpmap': fpmap, 'threads': threads, 'orphanThreads': orphan_threads,
        'fresh': fresh, 'choices': choices,
    }
    js = json.dumps(data, ensure_ascii=False).replace('</', '<\\/').replace('<!--', '<\\!--')
    live_note = ('Press <b>Live in the deck</b> to click through the real slide.' if live
                 else 'This deck is a PDF, so each page is one picture with no clicks.')
    body = (ASSETS / 'body.html').read_text(encoding='utf-8')
    for k, v in {
        '{{TITLE}}': html.escape(title), '{{BUILT}}': html.escape(data['built']),
        '{{BUILT_ISO}}': now.strftime('%Y-%m-%dT%H:%M'), '{{COUNT}}': str(len(slides)),
        '{{LIVE_NOTE}}': live_note, '{{DECK_PATH}}': html.escape(str(deck)),
        '{{PAGE_PATH}}': html.escape(str(page)), '{{SHOTS_PATH}}': html.escape(str(shots)),
        '{{TALK_PATH}}': html.escape(str(tfile)),
        '{{DATA}}': js,
    }.items():
        body = body.replace(k, v)

    results = [('conversation file', not terr, ' | '.join(terr)[-300:])]
    not_checked = []  # a check that could not run is said so; it never fails the build
    with tempfile.TemporaryDirectory(prefix='rs-build-') as tmp:
        tmp = pathlib.Path(tmp)
        (tmp / 'body.html').write_text(body, encoding='utf-8')
        script = (kit / 'asx-page.js').read_text(encoding='utf-8').rstrip() + '\n\n' + \
            (ASSETS / 'reviewer.js').read_text(encoding='utf-8')
        (tmp / 'page.js').write_text(script, encoding='utf-8')
        r = subprocess.run(['node', '--check', str(tmp / 'page.js')], capture_output=True, text=True)
        results.append(('script parses (node --check)', r.returncode == 0, r.stderr.strip()[-200:]))
        r = subprocess.run(['node', 'build-page.mjs', '--theme', theme_arg, '--body', str(tmp / 'body.html'),
                            '--title', title, '--out', str(page), '--script', str(tmp / 'page.js')],
                           cwd=kit, capture_output=True, text=True)
        last = (r.stdout.strip().splitlines() or [''])[-1]
        results.append(('page kit build', r.returncode == 0 and last.startswith('PASS'), (r.stderr or last).strip()[-300:]))
    if page.exists():
        tc = TagCheck()
        tc.feed(page.read_text(encoding='utf-8'))
        results.append(('no unclosed or stray tag', not tc.errors and not tc.stack, str(tc.errors[:3] or tc.stack[-3:])))
        result, note = copy_check(page, a.copy_check)
        if result:
            results.append(result)
        else:
            not_checked.append(note)
    if page.exists() and all(g for _, g, _ in results):  # record this build only when it passed
        if fresh_new:
            ffile.write_text(json.dumps({'fresh': fresh_new}), encoding='utf-8')
        if deck.suffix.lower() == '.html':  # keep the deck this page shows, as the next review's baseline
            keep = out / 'decks'
            keep.mkdir(exist_ok=True)
            shutil.copy2(deck, keep / (now.strftime('%Y-%m-%d-%H%M') + '.html'))
            reviewed = str(pathlib.Path(base['deck']).resolve()) if base and base.get('deck') else ''
            for old in sorted(keep.glob('????-??-??-????.html'))[:-6]:
                if str(old.resolve()) != reviewed:  # never the deck the person reviewed: "before" comes from it
                    old.unlink()
            print('deck copy ' + str(keep / (now.strftime('%Y-%m-%d-%H%M') + '.html')))
        versions.append({'built': data['built'], 'deck': str(deck),
                         'slides': [{'n': s['n'], 'id': s['id'], 'title': s['title'], 'fp': s['fp']} for s in slides]})
        vfile.write_text(json.dumps(versions[-20:], ensure_ascii=False, indent=1), encoding='utf-8')
    news = [s['n'] for s in slides if base and not s['base']]
    changed = [s['n'] for s in slides if s['base'] and s['base']['fp'] != s['fp']]
    print('slides %d, images %d, steps captured %d' % (len(slides), sum(len(s['shots']) for s in slides), states))
    if base:
        print('against the reviewed deck: new slides %s; changed slides %s' % (news or 'none', changed or 'none'))
    print('conversation threads %d (%d with no slide now)' % (len(threads), len(orphan_threads)))
    if choices or ndecided:
        nopt = sum(1 for c in choices for o in c['options'] if o.get('slide'))
        print('choices %d open, shown first (their %d option slides are left out of the list), %d decided'
              % (len(choices), nopt, ndecided))
    for n in notes:
        print('NOTE ' + n)
    for w in warn:
        print('WARN ' + w)
    ok = True
    for name, good, why in results:
        print(('PASS ' if good else 'FAIL ') + name + ('' if good or not why else ': ' + why))
        ok = ok and good
    for line in not_checked:
        print('NOT CHECKED ' + line)
    print('page ' + str(page))
    print('shots ' + str(shots))
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
