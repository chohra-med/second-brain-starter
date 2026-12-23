#!/usr/bin/env python3
"""Memory index check: is an assistant's private memory index still small, and are its links whole?

  python3 -I memory-index-check.py <index file> [--limit <bytes>] [--compare <older index>] [--folder <dir>]

The index is the one file an assistant loads in every session (for example a MEMORY.md of one-line
pointers). This check only reads. It reports the size against the limit (default 3,200 bytes), every
link to a .md file that does not exist in the folder, and the .md files in the folder that no line
links. With --compare it also lists links the older index had and this one lost, so a shortened
index can be proven to drop nothing.

Exit 0: under the limit, no broken link and, with --compare, no lost link. Exit 1: any of those
fails. Exit 2: wrong use. Python standard library only.
"""
import os
import re
import sys

LINK = re.compile(r"\]\(([^)\s]+\.md)\)")


def usage(message):
    sys.stderr.write("memory-index-check: " + message + "\n")
    sys.stderr.write("usage: memory-index-check.py <index file> [--limit <bytes>] [--compare <older index>] [--folder <dir>]\n")
    return 2


def main(argv):
    index, limit, older, folder = None, 3200, None, None
    args = argv[1:]
    i = 0
    while i < len(args):
        a = args[i]
        if a in ("--limit", "--compare", "--folder"):
            if i + 1 >= len(args):
                return usage(a + " needs a value")
            value = args[i + 1]
            if a == "--limit":
                if not value.isdigit() or int(value) < 1:
                    return usage("--limit takes a whole number of bytes")
                limit = int(value)
            elif a == "--compare":
                older = value
            else:
                folder = value
            i += 2
        elif a.startswith("--"):
            return usage("unknown option " + a)
        elif index is None:
            index, i = a, i + 1
        else:
            return usage("one index file only")
    if index is None:
        return usage("name the index file")
    if not os.path.isfile(index):
        return usage("no such file: " + index)
    if older is not None and not os.path.isfile(older):
        return usage("no such file: " + older)
    folder = folder or os.path.dirname(os.path.abspath(index))
    if not os.path.isdir(folder):
        return usage("no such folder: " + folder)

    data = open(index, "rb").read()
    text = data.decode("utf-8", errors="replace")
    links = set(LINK.findall(text))
    name = os.path.basename(index)
    files = sorted(f for f in os.listdir(folder) if f.endswith(".md") and f != name)
    broken = sorted(l for l in links if not os.path.isfile(os.path.join(folder, l)))
    unlinked = [f for f in files if f not in links]
    lost = []
    if older is not None:
        old_links = set(LINK.findall(open(older, "rb").read().decode("utf-8", errors="replace")))
        lost = sorted(old_links - links)

    size = len(data)
    print("index: %d bytes, %d lines, %d links" % (size, len(text.splitlines()), len(links)))
    print("limit: %d bytes, %s (%d bytes %s)" % (limit, "UNDER" if size < limit else "OVER",
                                                 abs(limit - size), "left" if size < limit else "too many"))
    print("links to a missing file: %d %s" % (len(broken), broken))
    print("files in the folder that no line links: %d %s" % (len(unlinked), unlinked))
    if older is not None:
        print("links the older index had and this one lost: %d %s" % (len(lost), lost))
    ok = size < limit and not broken and not lost
    print("RESULT: " + ("PASS" if ok else "FAIL"))
    if size >= limit:
        print("Over the limit: propose merges or shorter lines to the person. Never delete a memory file to pass.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
