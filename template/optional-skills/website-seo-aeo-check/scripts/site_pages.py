"""Helps to check the pages of a website from saved files. No network call, no change to the website.
Python 3.9 or newer, no packages. Run it with python3 -I.

  site_pages.py read <folder> --out <results folder> [--skip name ...]
      pages.csv (one row per page) and problems.csv (one row per hit)
  site_pages.py text <folder or file> --out <results folder>
      the visible text of each page, one block per line
  site_pages.py compare <requests.csv> <folder of the new version> --out <results folder>
      compare.csv: the same page today and in the new version. requests.csv needs the columns
      address and file, and lies beside the saved pages
  site_pages.py find <folder> <word> [word ...]
      each sentence with one of the words, for example: guarantee "the only" best
  site_pages.py repeats <folder>
      long text blocks that stand on 3 to 10 pages: pages that became nearly equal
  site_pages.py quotes <findings.csv> [--base <folder>]
      tests whether each quoted proof really stands in its file

Hits are hints: look at each one by hand before you report it.
"""
import argparse, csv, json, re, sys
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

DRAFT = re.compile(r"lorem ipsum|\bTODO\b|\bTBD\b|\bFIXME\b|screenshot needed|\bpending\b|(?-i:\[[A-Z][a-z]+ [^\]\n]{2,60}\])", re.I)
SILENT = {"script", "style", "noscript", "template", "svg"}
CODE = {"pre", "code"}
BLOCK = set("address article aside blockquote br button dd div dl dt figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr label li main nav ol option p pre section summary table td th tr ul".split())


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lang = self.title = self.description = self.canonical = self.robots = self.share_image = ""
        self.h1, self.images, self.links, self.ids, self.hreflang, self.blocks, self.text, self.prose = [], [], [], set(), [], [], [], []
        self.silent, self.code, self.in_title, self.in_h1, self.in_json = 0, 0, False, False, False

    def handle_starttag(self, tag, attrs):
        a = {k: (v or "") for k, v in attrs}
        raw = dict(attrs)
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "a" and a.get("name"):
            self.ids.add(a["name"])
        if tag == "html":
            self.lang = a.get("lang", "")
        elif tag == "title" and not self.silent and not self.title:
            self.in_title = True
        elif tag == "meta":
            name = (a.get("name") or a.get("property")).lower() if (a.get("name") or a.get("property")) else ""
            if name == "description":
                self.description = a.get("content", "").strip()
            elif name == "robots":
                self.robots = a.get("content", "").strip()
            elif name == "og:image":
                self.share_image = a.get("content", "").strip()
        elif tag == "link":
            rel = a.get("rel", "").lower().split()
            if "canonical" in rel:
                self.canonical = a.get("href", "").strip()
            if "alternate" in rel and a.get("hreflang"):
                self.hreflang.append(a["hreflang"])
        elif tag == "h1" and not self.silent:
            self.in_h1 = True
            self.h1.append("")
        elif tag == "img":
            self.images.append((a.get("src") or a.get("data-src", ""), "alt" in raw, a.get("alt", "").strip()))
        elif tag == "a" and "href" in a:
            self.links.append(a["href"].strip())
        if tag in BLOCK and not self.silent:
            self.gap()
        if tag == "script" and a.get("type", "").lower() == "application/ld+json":
            self.in_json = True
            self.blocks.append("")
        if tag in SILENT:
            self.silent += 1
        if tag in CODE:
            self.code += 1

    def gap(self):
        self.text.append("\n")
        self.prose.append("\n")
        if self.in_h1 and self.h1:
            self.h1[-1] += " "

    def handle_endtag(self, tag):
        if tag in BLOCK and not self.silent:
            self.gap()
        if tag in SILENT and self.silent:
            self.silent -= 1
        if tag in CODE and self.code:
            self.code -= 1
        if tag == "script":
            self.in_json = False
        elif tag == "title":
            self.in_title = False
        elif tag == "h1":
            self.in_h1 = False

    def handle_data(self, data):
        if self.in_json:
            self.blocks[-1] += data
        elif self.in_title:
            self.title += data
        elif not self.silent:
            self.text.append(data)
            if not self.code:
                self.prose.append(data)
            if self.in_h1:
                self.h1[-1] += data


def types(node):
    if isinstance(node, list):
        return [t for n in node for t in types(n)]
    if not isinstance(node, dict):
        return []
    own = node.get("@type", [])
    return ([own] if isinstance(own, str) else list(own)) + [t for v in node.values() for t in types(v)]


def squeeze(text):
    return re.sub(r"\s+", " ", text).strip()


def target(root, page, href):
    """Returns (file, fragment), an empty path for a dead link, or None when the link leaves the folder.
    A link with settings (?view=...) often builds its anchor with a script, so its fragment is not checked."""
    parts = urlsplit(href)
    if parts.scheme or parts.netloc or href.startswith(("mailto:", "tel:", "javascript:", "data:")):
        return None
    path = unquote(parts.path)
    if not path:
        return page, "" if parts.query else parts.fragment
    base = root / path.lstrip("/") if path.startswith("/") else page.parent / path
    for option in (base, base / "index.html", base.with_name(base.name + ".html")):
        if option.is_file():
            return option.resolve(), "" if parts.query else parts.fragment
    return None if not base.name else (Path(""), parts.fragment)


def load(file):
    p = Page()
    p.feed(file.read_text(encoding="utf-8", errors="replace"))
    return p


def found_types(p):
    out, broken = [], 0
    for b in p.blocks:
        try:
            out += types(json.loads(b))
        except ValueError:
            broken += 1
    return sorted(set(out)), broken


def lines(p):
    return [x for x in (squeeze(l) for l in "".join(p.text).split("\n")) if x]


def write(path, head, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as h:
        w = csv.writer(h)
        w.writerow(head)
        w.writerows(rows)


def text(args):
    src, out = Path(args.source).resolve(), Path(args.out).resolve()
    files = [src] if src.is_file() else sorted(src.rglob("*.html"))
    for f in files:
        name = f.name if src.is_file() else str(f.relative_to(src)).replace("/", "__")
        p = load(f)
        out.mkdir(parents=True, exist_ok=True)
        (out / (name + ".txt")).write_text("\n".join([f"Title: {squeeze(p.title)}", f"Description: {p.description}", "---"] + lines(p)) + "\n", encoding="utf-8")
    print(f"{len(files)} pages written as text to {out}")


def compare(args):
    table, new, rows, missing = Path(args.requests).resolve(), Path(args.folder).resolve(), [], 0
    for r in csv.DictReader(open(table, encoding="utf-8-sig")):
        old = table.parent / Path(r["file"]).name
        if not old.suffix == ".html" or not old.is_file():
            continue
        path = unquote(urlsplit(r["address"]).path).strip("/")
        match = next((c for c in (new / path / "index.html", new / (path + ".html"), new / path) if path and c.is_file()), None) if path else new / "index.html"
        if not match or not match.is_file():
            missing += 1
            rows.append([r["address"], "", "page missing in the new version", "", ""])
            continue
        a, b = load(old), load(match)
        ta, tb = " ".join(lines(a)), " ".join(lines(b))
        money = lambda x: ", ".join(sorted(set(re.findall(r"(?:[$€£]\s?\d[\d.,]*\d|\d[\d.,]*\s?(?:€|EUR|USD))", x))))
        for what, x, y in (("title", squeeze(a.title), squeeze(b.title)), ("description", a.description, b.description),
                           ("main heading", squeeze(" | ".join(a.h1)), squeeze(" | ".join(b.h1))),
                           ("structured data", ", ".join(found_types(a)[0]), ", ".join(found_types(b)[0])),
                           ("prices in the text", money(ta), money(tb)), ("words", len(ta.split()), len(tb.split())),
                           ("canonical", a.canonical, b.canonical)):
            rows.append([r["address"], match.relative_to(new), what if x != y else what + " (same)", x, y])
    write(Path(args.out).resolve() / "compare.csv", ["address", "new_file", "what", "today", "new_version"], rows)
    print(f"{len({r[0] for r in rows})} pages compared, {missing} missing in the new version, {sum('(same)' not in r[2] for r in rows)} differences")


def blocks(args):
    root = Path(args.folder).resolve()
    for f in sorted(root.rglob("*.html")):
        if not any(part in args.skip for part in f.relative_to(root).parts):
            for line in lines(load(f)):
                yield str(f.relative_to(root)), line


def find(args):
    n, rule = 0, re.compile("|".join(re.escape(w) for w in args.words), re.I)
    for name, line in blocks(args):
        for s in re.split(r"(?<=[.!?])\s+", line):
            if rule.search(s):
                n += 1
                print(f"{name}: {s[:240]}")
    print(f"{n} sentences")


def repeats(args):
    where = defaultdict(set)
    for name, line in blocks(args):
        if len(line) >= 90:
            where[line].add(name)
    hits = sorted((x for x in where.items() if 3 <= len(x[1]) <= 10), key=lambda x: -len(x[1]))
    for line, names in hits:
        print(f"{len(names)} pages: {line[:120]}\n    " + ", ".join(sorted(names)))
    print(f"{len(hits)} text blocks stand on 3 to 10 pages")


def quotes(args):
    table = Path(args.findings).resolve()
    base, bad, n = Path(args.base).resolve() if args.base else table.parent, 0, 0
    flat = lambda x: re.sub(r"\s+", " ", x.replace("\u2019", "'").replace("\u00a0", " ")).strip().lower()
    for r in csv.DictReader(open(table, encoding="utf-8-sig")):
        row = {k: v or "" for k, v in r.items() if k}
        number = row.get("id") or row.get("number") or "?"
        files = [base / f.strip() for f in row.get("proof_file_or_address", "").split(" ; ") if f.strip() and not f.strip().startswith("http")]
        if not files or not row.get("proof_text"):
            print(f"{number}: no file or no quote to test")
            continue
        stock = ""
        for f in files:
            if f.is_file():
                raw = f.read_text(encoding="utf-8", errors="replace")
                stock += flat(raw) + " " + (flat(" ".join(lines(load(f)))) if f.suffix == ".html" else "") + " "
            else:
                print(f"{number}: file not found: {f}")
        for q in row["proof_text"].split(" ; "):
            n += 1
            if not all(flat(part) in stock for part in re.split(r"\.\.\.|\u2026|\[\.\.\.\]", q) if part.strip()):
                bad += 1
                print(f"{number}: not found word for word: {q[:120]}")
    print(f"{n} quotes tested, {bad} not found")


def read(args):
    root, out = Path(args.folder).resolve(), Path(args.out).resolve()
    if not root.is_dir():
        sys.exit(f"Not a folder: {root}")
    if out == root or root in out.parents:
        sys.exit("Choose a results folder outside the website folder.")
    files = [f for f in sorted(root.rglob("*.html")) if not set(args.skip) & set(f.relative_to(root).parts)]
    if not files:
        sys.exit(f"No HTML file in {root}")

    pages, problems = {}, []
    for f in files:
        p = Page()
        p.feed(f.read_text(encoding="utf-8", errors="replace"))
        p.name = str(f.relative_to(root))
        pages[f] = p

    def hit(p, kind, detail):
        problems.append((p.name, kind, squeeze(str(detail))[:200]))

    titles, descriptions, linked = defaultdict(list), defaultdict(list), set()
    rows = []
    for f, p in pages.items():
        title, body, prose = squeeze(p.title), squeeze(" ".join(p.text)), squeeze(" ".join(p.prose))
        h1 = [squeeze(h) for h in p.h1]
        found, broken = [], 0
        for b in p.blocks:
            try:
                found += types(json.loads(b))
            except ValueError as e:
                broken += 1
                hit(p, "structured data does not parse", e)
        titles[title].append(p.name)
        descriptions[p.description].append(p.name)
        if not title: hit(p, "no title", "")
        if not p.description: hit(p, "no description", "")
        if len(h1) != 1: hit(p, f"{len(h1)} main headings", " | ".join(h1))
        if not p.lang: hit(p, "no language", "")
        if not p.canonical: hit(p, "no canonical", "")
        for src, has, _ in p.images:
            if not has: hit(p, "image without alt", src)
        for m in DRAFT.finditer(prose):
            hit(p, "possible draft text", prose[max(0, m.start() - 50):m.end() + 50])
        for href in p.links:
            t = target(root, f, href)
            if t is None:
                continue
            file, fragment = t
            if file == Path(""):
                hit(p, "dead internal link", href)
            elif file in pages:
                if file != f: linked.add(file)
                if fragment and not fragment.startswith((":~:", "/", "!")) and unquote(fragment) not in pages[file].ids:
                    hit(p, "anchor not found", href)
        rows.append([p.name, p.lang, title, len(title), p.description, len(p.description), len(h1), " | ".join(h1),
                     p.canonical, p.robots, ",".join(sorted(set(found))), broken, p.share_image, " ".join(p.hreflang),
                     len(p.images), sum(not has for _, has, _ in p.images), sum(has and not alt for _, has, alt in p.images),
                     len(p.links), len(body.split())])
    for what, group in (("title", titles), ("description", descriptions)):
        for text, names in group.items():
            if text and len(names) > 1:
                for n in names:
                    problems.append((n, f"repeated {what}", f"{len(names)} pages: {text}"[:200]))
    hidden = [p.name for p in pages.values() if "noindex" in p.robots.lower()]
    if hidden:
        problems.append(("all" if len(hidden) == len(pages) else "several", "noindex", f"{len(hidden)} of {len(pages)} pages, see pages.csv"))
        if len(hidden) < len(pages):
            problems.append(("several", "page without noindex on a hidden site" if len(hidden) > len(pages) / 2 else "noindex on single pages",
                             ", ".join(p.name for p in pages.values() if ("noindex" in p.robots.lower()) == (len(hidden) <= len(pages) / 2))[:600]))
    for f, p in pages.items():
        if f not in linked and p.name != "index.html":
            hit(p, "no page in the folder links here", "")

    write(out / "pages.csv", "page lang title title_length description description_length h1_count h1 canonical robots structured_data "
          "structured_data_errors share_image hreflang images images_without_alt images_empty_alt links words".split(), rows)
    write(out / "problems.csv", ["page", "problem", "detail"], sorted(problems, key=lambda r: (r[1], r[0])))
    count = defaultdict(int)
    for _, kind, _ in problems:
        count[kind] += 1
    print(f"{len(rows)} pages read, {len(problems)} hits")
    for kind, n in sorted(count.items(), key=lambda x: -x[1]):
        print(f"{n:6}  {kind}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="job", required=True)
    a = sub.add_parser("read"); a.add_argument("folder"); a.add_argument("--out", required=True); a.add_argument("--skip", nargs="*", default=["node_modules", ".git"]); a.set_defaults(run=read)
    a = sub.add_parser("text"); a.add_argument("source"); a.add_argument("--out", required=True); a.set_defaults(run=text)
    a = sub.add_parser("compare"); a.add_argument("requests"); a.add_argument("folder"); a.add_argument("--out", required=True); a.set_defaults(run=compare)
    a = sub.add_parser("find"); a.add_argument("folder"); a.add_argument("words", nargs="+"); a.set_defaults(run=find, skip=["node_modules", ".git"])
    a = sub.add_parser("repeats"); a.add_argument("folder"); a.add_argument("--skip", nargs="*", default=["node_modules", ".git"]); a.set_defaults(run=repeats)
    a = sub.add_parser("quotes"); a.add_argument("findings"); a.add_argument("--base"); a.set_defaults(run=quotes)
    args = ap.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
