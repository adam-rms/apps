// The text in the plan's picture: real letter outlines, as wide as the editor's own text.
import { describe, expect, test } from "vitest";
import { textOutlines, textWidth } from "../src/ai/picture/font";
import { BOLD, REGULAR } from "../src/ai/picture/glyphs";
import { rasterise } from "../src/ai/picture/raster";
import { textWidth as editorWidth } from "../src/canvas/texts";

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));

/** The box round a line's outlines. */
function box(outlines: number[][]) {
  const xs = outlines.flatMap((o) => o.filter((_, i) => i % 2 === 0));
  const ys = outlines.flatMap((o) => o.filter((_, i) => i % 2 === 1));
  return {
    x0: Math.min(...xs),
    x1: Math.max(...xs),
    y0: Math.min(...ys),
    y1: Math.max(...ys),
  };
}

describe("the picture's text", () => {
  test("is as wide as the editor counts Helvetica, letter for letter", () => {
    for (const character of ASCII)
      expect(
        Math.abs(textWidth(character, 1000) - editorWidth(character, 1000)),
        JSON.stringify(character),
      ).toBeLessThanOrEqual(1);
    const line = "Advance truss (7.5 m) - Front warm, L201 & L205";
    expect(textWidth(line, 10)).toBeCloseTo(editorWidth(line, 10), 0);
  });

  test("bold is wider, and italic keeps its width but leans", () => {
    const line = "Boom SL 1 channel 71";
    expect(textWidth(line, 10, { bold: true })).toBeGreaterThan(
      textWidth(line, 10),
    );
    expect(textWidth(line, 10, { italic: true })).toBe(textWidth(line, 10));
    const upright = box(textOutlines("l", 1000));
    const leant = box(textOutlines("l", 1000, { italic: true }));
    expect(leant.x1).toBeGreaterThan(upright.x1 + 100);
    expect(leant.y0).toBe(upright.y0);
  });

  test("covers both weights for the same characters, accents and signs included", () => {
    expect(Object.keys(BOLD)).toEqual(Object.keys(REGULAR));
    for (const character of [...ASCII, ..."éüçñøÅŁž–—‘’“”•…€°×±½µΩ"]) {
      expect(REGULAR[character], character).toBeDefined();
      if (character !== " ")
        expect(textOutlines(character, 1000).length, character).toBeGreaterThan(
          0,
        );
    }
    // An accent stands above its letter.
    expect(box(textOutlines("É", 1000)).y0).toBeLessThan(
      box(textOutlines("E", 1000)).y0,
    );
  });

  test("letters stand on the baseline and capitals are about 0.7 of the size", () => {
    const capital = box(textOutlines("H", 1000));
    expect(capital.y1).toBe(0);
    expect(-capital.y0).toBeGreaterThan(670);
    expect(-capital.y0).toBeLessThan(730);
    // A descender goes below it.
    expect(box(textOutlines("g", 1000)).y1).toBeGreaterThan(150);
  });

  test("a character with no outline is a box, not a gap", () => {
    expect(textOutlines("☃", 1000)).toHaveLength(2);
    expect(textWidth("☃", 1000)).toBe(556);
  });

  test("is drawn solid, with the holes in its letters left open", () => {
    // One large "O": ink in its stroke, paper in its middle.
    const drawn = rasterise(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><text x="11" y="86" font-size="100" fill="#000">O</text></svg>',
      200,
    );
    const at = (x: number, y: number) =>
      drawn.pixels[(y * drawn.width + x) * 3];
    expect(at(100, 100)).toBe(255);
    expect(at(38, 100)).toBe(0);
    expect(at(100, 38)).toBe(0);
  });
});
