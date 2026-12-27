// Text for the plan's picture. The App's functions run where no font can be loaded, so the
// letters are drawn from outlines kept in glyphs.ts: Arimo, a font made to Helvetica's widths.
// The editor and its PDF set text in Helvetica, so a word is as wide here as it is there, which
// matters when the picture is used to judge whether labels overlap.
import { BOLD, REGULAR, type Glyphs } from "./glyphs";
import { flattenPath } from "./path";

export interface TextStyle {
  bold?: boolean;
  italic?: boolean;
}

// Italic is the upright outline leant over, as Helvetica's own oblique is. It keeps its widths.
const LEAN = Math.tan((12 * Math.PI) / 180);

/** Drawn for a character the outlines don't cover: an empty box, as wide as a digit. */
const MISSING: [number, string] = [
  556,
  "m60 0l0 -716l436 0l0 716zm60 -60l316 0l0 -596l-316 0z",
];

const glyph = (glyphs: Glyphs, character: string): [number, string] =>
  glyphs[character] ??
  // An accent that isn't covered is left off, not drawn as a box.
  glyphs[character.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")] ??
  // A no-break space, and the other spaces.
  (/^\s$/u.test(character) ? glyphs[" "] : MISSING);

/** How wide a line of text is, in the units its size is given in. */
export function textWidth(
  text: string,
  size: number,
  style: TextStyle = {},
): number {
  const glyphs = style.bold ? BOLD : REGULAR;
  let width = 0;
  for (const character of text) width += glyph(glyphs, character)[0];
  return (width / 1000) * size;
}

/**
 * A line of text as closed outlines to fill, starting at x = 0 on a baseline at y = 0, with y
 * running down as in SVG. Each is a flat list of x, y. `flat` is how far a curve may stray from
 * its true line, in the same units as `size`.
 */
export function textOutlines(
  text: string,
  size: number,
  style: TextStyle = {},
  flat = size / 200,
): number[][] {
  const glyphs = style.bold ? BOLD : REGULAR;
  const scale = size / 1000;
  const outlines: number[][] = [];
  let pen = 0;
  for (const character of text) {
    const [advance, path] = glyph(glyphs, character);
    for (const { points } of flattenPath(path, flat / scale)) {
      if (points.length < 6) continue;
      const placed = new Array<number>(points.length);
      for (let i = 0; i < points.length; i += 2) {
        const y = points[i + 1];
        placed[i] = (pen + points[i] - (style.italic ? y * LEAN : 0)) * scale;
        placed[i + 1] = y * scale;
      }
      outlines.push(placed);
    }
    pen += advance;
  }
  return outlines;
}
