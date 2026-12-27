"""Writes src/ai/picture/glyphs.ts: the letter outlines the plan picture draws its text with.

The outlines are Arimo's (regular and bold), a font made to the same widths as Helvetica, which is
what the editor and its PDF set text in. Arimo is under the SIL Open Font License 1.1, and so is
the file this writes: see src/ai/picture/OFL.txt.

This isn't part of the build. Run it by hand to change which characters are covered:

    npm install --no-save @fontsource/arimo
    pip install fonttools brotli
    python3 apps/lighting-plan/scripts/glyphs.py node_modules/@fontsource/arimo/files
"""

import json
import sys
from pathlib import Path

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

# Basic Latin, Latin-1 and Latin Extended-A, then the punctuation and signs plans use.
WANTED = (
    list(range(0x20, 0x7F))
    + list(range(0xA1, 0x180))
    + [0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2032, 0x2033]
    + [0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2248, 0x2260, 0x2264, 0x2265]
    + [0x2126, 0x3A9, 0x3BC, 0x394, 0x3C0, 0x2300, 0x2205]
)
UNITS = 1000


def outline(font, name, scale):
    """A glyph as SVG path data in thousandths of the text's size, y down from the baseline."""
    pen = DecomposingRecordingPen(font.getGlyphSet())
    font.getGlyphSet()[name].draw(pen)
    out = []
    at = start = (0, 0)

    def point(p):
        return (round(p[0] * scale), round(-p[1] * scale))

    def rel(p):
        q = point(p)
        d = (q[0] - at[0], q[1] - at[1])
        return q, d

    def numbers(values):
        # A minus sign separates as well as a space does.
        text = ""
        for value in values:
            text += (" " if value >= 0 and text else "") + str(value)
        return text

    for kind, points in pen.value:
        if kind == "moveTo":
            q, d = rel(points[0])
            out.append("m" + numbers(d))
            at = start = q
        elif kind == "lineTo":
            q, d = rel(points[0])
            if d != (0, 0):
                out.append("l" + numbers(d))
            at = q
        elif kind == "qCurveTo":
            # TrueType runs of off-curve points have an on-curve point midway between each pair.
            offs, end = list(points[:-1]), points[-1]
            for i, off in enumerate(offs):
                to = end if i == len(offs) - 1 else (
                    (off[0] + offs[i + 1][0]) / 2,
                    (off[1] + offs[i + 1][1]) / 2,
                )
                c = point(off)
                q = point(to)
                out.append(
                    "q" + numbers((c[0] - at[0], c[1] - at[1], q[0] - at[0], q[1] - at[1]))
                )
                at = q
        elif kind in ("closePath", "endPath"):
            # Closing a path puts the pen back where the path began.
            out.append("z")
            at = start
        else:
            raise SystemExit(f"{name}: {kind} isn't handled")
    return "".join(out)


def style(folder, weight):
    glyphs = {}
    for subset in ("latin", "latin-ext", "greek"):
        path = folder / f"arimo-{subset}-{weight}-normal.woff2"
        if not path.exists():
            continue
        font = TTFont(path)
        scale = UNITS / font["head"].unitsPerEm
        cmap = font.getBestCmap()
        for code in WANTED:
            if code in glyphs or code not in cmap:
                continue
            name = cmap[code]
            glyphs[code] = [round(font["hmtx"][name][0] * scale), outline(font, name, scale)]
    return glyphs


def main():
    folder = Path(sys.argv[1])
    regular = style(folder, 400)
    bold = style(folder, 700)
    lines = [
        "// Letter outlines for the plan picture. Written by scripts/glyphs.py: don't edit by hand.",
        "//",
        "// These are the outlines of Arimo Regular and Arimo Bold, Copyright 2020 The Arimo Project",
        "// Authors (https://github.com/googlefonts/arimo), cut down to the characters below and written",
        "// as path data. Unlike the rest of this repository, this file is licensed under the SIL Open",
        "// Font License, Version 1.1: see OFL.txt beside it.",
        "//",
        "// Each character is [how far the next one starts, its outline], in thousandths of the text's",
        "// size, with y measured down from the baseline.",
        "/* prettier-ignore */",
        "export type Glyphs = Record<string, [number, string]>;",
    ]
    for name, glyphs in (("REGULAR", regular), ("BOLD", bold)):
        lines.append("/* prettier-ignore */")
        lines.append(f"export const {name}: Glyphs = {{")
        for code in sorted(glyphs):
            advance, path = glyphs[code]
            lines.append(f"  {json.dumps(chr(code), ensure_ascii=False)}: [{advance}, {json.dumps(path)}],")
        lines.append("};")
    out = Path(__file__).parent.parent / "src/ai/picture/glyphs.ts"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(regular)} regular and {len(bold)} bold characters, {out.stat().st_size} bytes")


main()
