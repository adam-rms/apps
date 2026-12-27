"""Writes the font the lighting plan is set in, in the two forms the App needs.

The font is Arimo, which has the same widths as Helvetica. It is under the SIL Open Font License
1.1, and so are the two files this writes: see src/font/OFL.txt.

- src/font/faces.ts: regular, bold, italic and bold italic as TrueType files in base64, cut down
  to the characters below. The editor and public links draw with them, and the PDF embeds them.
- src/ai/picture/glyphs.ts: regular and bold as outlines, for the picture the App's functions
  draw where no font can be loaded.

This isn't part of the build. Run it by hand to change which characters are covered, with the
folder holding Arimo[wght].ttf and Arimo-Italic[wght].ttf from https://github.com/googlefonts/arimo:

    pip install fonttools
    python3 apps/lighting-plan/scripts/fonts.py <folder>
"""

import base64
import io
import json
import sys
from pathlib import Path

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

# Basic Latin, Latin-1 and Latin Extended-A, then the punctuation and signs plans use.
WANTED = (
    list(range(0x20, 0x7F))
    + list(range(0xA0, 0x180))
    + [0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2020, 0x2021]
    + [0x2022, 0x2026, 0x2030, 0x2032, 0x2033, 0x2039, 0x203A]
    + [0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2248, 0x2260, 0x2264, 0x2265]
    + [0x2126, 0x3A9, 0x3BC, 0xB5, 0x394, 0x3C0, 0x2300, 0x2205]
)
FACES = (
    ("REGULAR", "Arimo[wght].ttf", 400),
    ("BOLD", "Arimo[wght].ttf", 700),
    ("ITALIC", "Arimo-Italic[wght].ttf", 400),
    ("BOLD_ITALIC", "Arimo-Italic[wght].ttf", 700),
)
NOTICE = [
    "// This is Arimo, Copyright 2020 The Arimo Project Authors (https://github.com/googlefonts/arimo),",
    "// cut down to the characters the App covers. Unlike the rest of this repository, this file is",
    "// licensed under the SIL Open Font License, Version 1.1: see src/font/OFL.txt.",
]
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


def face(folder, file, weight):
    """One weight of one file, with only the characters wanted."""
    font = instancer.instantiateVariableFont(TTFont(folder / file), {"wght": weight})
    options = subset.Options()
    options.layout_features = []
    options.hinting = False
    options.notdef_outline = True
    options.glyph_names = False
    cut = subset.Subsetter(options)
    cut.populate(unicodes=WANTED)
    cut.subset(font)
    return font


def glyphs_of(font):
    scale = UNITS / font["head"].unitsPerEm
    return {
        code: [round(font["hmtx"][name][0] * scale), outline(font, name, scale)]
        for code, name in font.getBestCmap().items()
        if code != 0xA0
    }


def main():
    folder = Path(sys.argv[1])
    src = Path(__file__).parent.parent / "src"
    faces = [(name, face(folder, file, weight)) for name, file, weight in FACES]

    lines = [
        "// The plan's font as TrueType files in base64. Written by scripts/fonts.py: don't edit by hand.",
        "//",
        *NOTICE,
    ]
    for name, font in faces:
        data = io.BytesIO()
        font.save(data)
        lines.append("/* prettier-ignore */")
        lines.append(f"export const {name} = {json.dumps(base64.b64encode(data.getvalue()).decode())};")
    out = src / "font/faces.ts"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{out.name}: {out.stat().st_size} bytes")

    lines = [
        "// Letter outlines for the plan picture. Written by scripts/fonts.py: don't edit by hand.",
        "//",
        *NOTICE,
        "//",
        "// Each character is [how far the next one starts, its outline], in thousandths of the text's",
        "// size, with y measured down from the baseline.",
        "/* prettier-ignore */",
        "export type Glyphs = Record<string, [number, string]>;",
    ]
    # Only the upright faces: the picture leans them for italic, which keeps the App's functions
    # inside the size their code may be. Arimo's italic has the same widths.
    for name, font in faces[:2]:
        glyphs = glyphs_of(font)
        lines.append("/* prettier-ignore */")
        lines.append(f"export const {name}: Glyphs = {{")
        for code in sorted(glyphs):
            advance, path = glyphs[code]
            lines.append(f"  {json.dumps(chr(code), ensure_ascii=False)}: [{advance}, {json.dumps(path)}],")
        lines.append("};")
    out = src / "ai/picture/glyphs.ts"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{out.name}: {len(glyphs)} characters a face, {out.stat().st_size} bytes")


main()
