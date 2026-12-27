import { describe, expect, it } from "vitest";
import { fixtureTypeSchema } from "../src/model";
import {
  SYMBOL_LIBRARY,
  fixtureTypeFromLibrary,
  librarySymbol,
} from "../src/symbols";

describe("the symbol library", () => {
  it("gives every fixture a key of its own", () => {
    const keys = SYMBOL_LIBRARY.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it.each(SYMBOL_LIBRARY.map((f) => [f.key, f] as const))(
    "draws %s",
    (_key, fixture) => {
      const symbol = librarySymbol(fixture);
      // Only moves, lines, arcs and closes, with no number gone wrong.
      expect(symbol.path).toMatch(/^[MLAZ0-9 .-]+$/);
      expect(symbol.detailPath).toMatch(/^[MLAZ0-9 .-]*$/);
      expect(symbol.path.endsWith("Z")).toBe(true);
      const { minX, minY, maxX, maxY } = symbol.bounds;
      for (const v of [minX, minY, maxX, maxY, symbol.label.x, symbol.label.y])
        expect(Number.isFinite(v)).toBe(true);
      // The symbol covers its hanging point, or for an accessory, starts at it.
      expect(minX).toBeLessThanOrEqual(0);
      expect(maxX).toBeGreaterThanOrEqual(0);
      expect(minY).toBeLessThanOrEqual(0);
      expect(maxY).toBeGreaterThanOrEqual(0);
      // The channel number sits inside the symbol.
      expect(symbol.label.clearRadius).toBeGreaterThan(0);
      expect(symbol.label.x).toBeGreaterThanOrEqual(minX);
      expect(symbol.label.x).toBeLessThanOrEqual(maxX);
      expect(symbol.label.y).toBeGreaterThanOrEqual(minY);
      expect(symbol.label.y).toBeLessThanOrEqual(maxY);
      expect(
        fixtureTypeSchema.parse(fixtureTypeFromLibrary(fixture, "t1")).symbol
          .key,
      ).toBe(fixture.key);
    },
  );

  it("says where every named fixture's figures came from", () => {
    for (const f of SYMBOL_LIBRARY) {
      if (!f.manufacturer) continue;
      expect(f.sources?.length, f.key).toBeGreaterThan(0);
      for (const s of f.sources ?? []) expect(s.url).toMatch(/^https:\/\//);
    }
  });

  it("draws a light with its front towards +y", () => {
    const par = librarySymbol(
      SYMBOL_LIBRARY.find((f) => f.key === "generic-par-64")!,
    );
    // A PAR can hangs nearer its front than its back.
    expect(par.bounds.maxY).toBeLessThan(-par.bounds.minY);
  });
});
