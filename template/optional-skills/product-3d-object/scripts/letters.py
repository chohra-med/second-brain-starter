#!/usr/bin/env python3
"""letters.py <font.woff2|ttf> <out letters.js> [weight] : outlines of a font for raised 3D letters. Only needed for another font.

The template already holds Hanken Grotesk at weight 850 with A to Z, a to z, digits, signs, umlauts and French accents.
Needs: pip install fonttools brotli
"""
import json, sys
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;!?&+-/'\"#@%()*=<>€$ÄÖÜäöüßÀÂÇÉÈÊËÎÏÔÙÛàâçéèêëîïôùûñÑ→·"


def main(src, out, weight=850):
    f = TTFont(src)
    if "fvar" in f:
        f = instancer.instantiateVariableFont(f, {a.axisTag: (weight if a.axisTag == "wght" else a.defaultValue) for a in f["fvar"].axes})
    cmap, gs, glyphs, missing = f.getBestCmap(), f.getGlyphSet(), {}, []
    r = lambda v: int(v) if float(v).is_integer() else round(float(v), 1)
    for ch in SET:
        if ord(ch) not in cmap:
            missing.append(ch); continue
        name = cmap[ord(ch)]; pen = DecomposingRecordingPen(gs); gs[name].draw(pen); cs, cur = [], []
        for op, a in pen.value:
            if op == "moveTo": cur = [["M", r(a[0][0]), r(a[0][1])]]; start = a[0]
            elif op == "lineTo": cur.append(["L", r(a[0][0]), r(a[0][1])])
            elif op == "curveTo": cur.append(["C"] + [r(v) for p in a for v in p])
            elif op == "qCurveTo":
                pts = list(a)
                if pts[-1] is None:  # a contour without a point on the curve
                    off = pts[:-1]; start = ((off[-1][0] + off[0][0]) / 2, (off[-1][1] + off[0][1]) / 2); cur = [["M", r(start[0]), r(start[1])]]; pts = off + [start]
                for i in range(len(pts) - 2):
                    p, q = pts[i], pts[i + 1]; cur.append(["Q", r(p[0]), r(p[1]), r((p[0] + q[0]) / 2), r((p[1] + q[1]) / 2)])
                cur.append(["Q", r(pts[-2][0]), r(pts[-2][1]), r(pts[-1][0]), r(pts[-1][1])] if len(pts) > 1 else ["L", r(pts[0][0]), r(pts[0][1])])
            elif op in ("closePath", "endPath"): cs.append(cur)
        glyphs[ch] = {"w": r(gs[name].width), "c": cs}
    fam = f["name"].getDebugName(1)
    open(out, "w", encoding="utf-8").write(f"// {fam} {weight} outlines, used for raised 3D letters (Hanken Grotesk: SIL Open Font License). Made by scripts/letters.py.\nexport const UPM={f['head'].unitsPerEm};\nexport const GLYPHS=" + json.dumps(glyphs, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(len(glyphs), "letters, missing:", "".join(missing) or "none")


if __name__ == "__main__":
    if len(sys.argv) < 3: sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 850)
