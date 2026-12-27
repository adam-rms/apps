// A plain stroke font of our own for the plan's picture, where no font file can be loaded.
// Every letter is a few straight lines, so it stays readable when small or turned.
//
// Each glyph is a list of polylines, as points written "xy": x from 0 to 4 across, y from 0 to
// 8 up, with the baseline at 2, the top of a small letter at 6 and of a capital at 8.

const GLYPHS: Record<string, string> = {
  A: "02 28 42,15 35",
  B: "02 08 38 47 46 35 05,35 44 43 32 02",
  C: "47 38 18 07 03 12 32 43",
  D: "02 08 28 47 43 22 02",
  E: "42 02 08 48,05 35",
  F: "02 08 48,05 35",
  G: "47 38 18 07 03 12 32 43 45 25",
  H: "02 08,42 48,05 45",
  I: "12 32,22 28,18 38",
  J: "03 12 32 43 48",
  K: "02 08,48 05 42",
  L: "08 02 42",
  M: "02 08 25 48 42",
  N: "02 08 42 48",
  O: "18 38 47 43 32 12 03 07 18",
  P: "02 08 38 47 46 35 05",
  Q: "18 38 47 43 32 12 03 07 18,24 42",
  R: "02 08 38 47 46 35 05,25 42",
  S: "47 38 18 07 06 15 35 44 43 32 12 03",
  T: "08 48,22 28",
  U: "08 03 12 32 43 48",
  V: "08 22 48",
  W: "08 12 25 32 48",
  X: "02 48,08 42",
  Y: "08 25 48,25 22",
  Z: "08 48 02 42",
  "0": "18 38 47 43 32 12 03 07 18",
  "1": "17 28 22,12 32",
  "2": "07 18 38 47 46 02 42",
  "3": "07 18 38 47 46 35 25,35 44 43 32 12 03",
  "4": "32 38 04 44",
  "5": "48 08 05 35 44 43 32 12 03",
  "6": "38 18 07 03 12 32 43 44 35 05",
  "7": "08 48 22",
  "8": "18 38 47 46 35 15 06 07 18,15 04 03 12 32 43 44 35",
  "9": "12 32 43 47 38 18 07 06 15 45",
  a: "06 36 45 42,44 14 03 12 32 43",
  b: "08 02,04 16 36 45 43 32 02",
  c: "45 36 16 05 03 12 32 43",
  d: "48 42,45 36 16 05 03 12 32 43",
  e: "04 44 45 36 16 05 03 12 32 43",
  f: "38 28 17 12,05 35",
  g: "43 32 12 03 05 16 36 45,46 41 30 10 01",
  h: "08 02,05 16 36 45 42",
  i: "22 26,28 28",
  j: "26 21 10 00,28 28",
  k: "08 02,46 04 42",
  l: "28 22",
  m: "02 06,05 16 25 22,25 36 45 42",
  n: "02 06,05 16 36 45 42",
  o: "16 36 45 43 32 12 03 05 16",
  p: "00 06,05 16 36 45 43 32 12 03",
  q: "46 40,45 36 16 05 03 12 32 43",
  r: "02 06,04 16 36",
  s: "45 36 16 05 14 34 43 32 12 03",
  t: "18 13 22 32,06 36",
  u: "06 03 12 32 43,46 42",
  v: "06 22 46",
  w: "06 12 25 32 46",
  x: "02 46,06 42",
  y: "06 22,46 10",
  z: "06 46 02 42",
  ".": "22 22",
  ",": "22 11",
  ":": "22 22,25 25",
  ";": "22 11,25 25",
  "-": "15 35",
  _: "01 41",
  "+": "05 45,23 27",
  "=": "04 44,06 46",
  "/": "02 48",
  "\\": "08 42",
  "(": "38 27 23 32",
  ")": "18 27 23 12",
  "[": "38 18 12 32",
  "]": "18 38 32 12",
  "{": "38 27 23 32",
  "}": "18 27 23 12",
  "'": "28 26",
  '"': "18 16,38 36",
  "!": "28 24,22 22",
  "?": "07 18 38 47 46 25 24,22 22",
  "#": "12 18,32 38,04 44,06 46",
  "%": "02 48,08 18 17 07 08,32 42 43 33 32",
  "&": "42 06 07 18 28 27 03 12 22 44",
  "*": "14 38,18 34,06 46",
  "@": "43 45 25 24 44 47 38 18 07 03 12 32",
  "<": "47 05 43",
  ">": "07 45 03",
  "°": "28 38 37 27 28",
  "|": "20 28",
  "~": "05 16 34 45",
  "^": "06 28 46",
  "`": "18 27",
  $: "46 37 17 06 15 35 44 33 13 04,28 22",
  "×": "03 47,07 43",
};

/** Drawn for a character the font doesn't have. */
const UNKNOWN = "12 32 36 16 12";
/** Letters half as wide as the rest. */
const NARROW = new Set(" .,:;!'|il".split(""));

const parsed = new Map<string, number[][]>();
function glyph(character: string): number[][] {
  let lines = parsed.get(character);
  if (!lines) {
    lines = (GLYPHS[character] ?? UNKNOWN)
      .split(",")
      .map((line) =>
        line
          .split(" ")
          .flatMap((point) => [Number(point[0]), Number(point[1]) - 2]),
      );
    parsed.set(character, lines);
  }
  return lines;
}

/** Accents off, and the dashes and quotes people paste in made plain. */
const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');

// One unit of the grid, as a share of the font size: across and up.
const ACROSS = 0.095;
const UP = 0.12;

/** How wide a line of text is, in the units its size is given in. */
export function strokeTextWidth(text: string, size: number): number {
  let units = 0;
  for (const character of plain(text)) units += NARROW.has(character) ? 4 : 6;
  return Math.max(0, units - 2) * ACROSS * size;
}

/**
 * A line of text as polylines, starting at x = 0 on a baseline at y = 0, with y running down as
 * in SVG. Each is a flat list of x, y.
 */
export function strokeText(text: string, size: number): number[][] {
  const lines: number[][] = [];
  let pen = 0;
  for (const character of plain(text)) {
    const narrow = NARROW.has(character);
    if (character !== " ")
      for (const line of glyph(character)) {
        const points: number[] = [];
        for (let i = 0; i < line.length; i += 2)
          points.push(
            (pen + line[i] - (narrow ? 1 : 0)) * ACROSS * size,
            -line[i + 1] * UP * size,
          );
        lines.push(points);
      }
    pen += narrow ? 4 : 6;
  }
  return lines;
}
