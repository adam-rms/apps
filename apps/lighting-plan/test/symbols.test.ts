import { describe, expect, it } from "vitest";
import { fixtureTypeSchema } from "../src/model";
import {
  SYMBOL_LIBRARY,
  fixtureTypeFromLibrary,
  librarySymbol,
  searchLibrary,
} from "../src/symbols";
import { ALIASES } from "../src/symbols/aliases";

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

describe("searching the library", () => {
  const first = (text: string) => searchLibrary(text)[0]?.key;

  it("gives every fixture aliases, and has none for a fixture that isn't there", () => {
    const keys = new Set(SYMBOL_LIBRARY.map((f) => f.key));
    for (const key of Object.keys(ALIASES))
      expect(keys.has(key), key).toBe(true);
    for (const f of SYMBOL_LIBRARY)
      expect(f.aliases.length, f.key).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ["mac viper", "martin-mac-viper-profile"],
    ["MacViper", "martin-mac-viper-profile"],
    ["viper", "martin-mac-viper-profile"],
    ["s4 26", "etc-source-four-26"],
    ["source 4 26", "etc-source-four-26"],
    ["source four 50", "etc-source-four-50"],
    ["s4 junior zoom", "etc-source-four-jr-zoom"],
    ["s4 par", "etc-source-four-par-ea"],
    ["sharpy", "claypaky-sharpy"],
    ["clay paky sharpy plus", "claypaky-sharpy-plus"],
    ["megapoint", "robe-megapointe"],
    ["spider", "robe-spiider"],
    ["aura xb", "martin-mac-aura-xb"],
    ["quartet fresnel", "strand-quartet-f"],
    ["sl 23/50", "strand-sl-23-50"],
    ["rj 614", "robert-juliat-614sx"],
    ["lustr x8", "etc-source-four-led-series-3-lustr-x8"],
    ["atomic", "martin-atomic-3000-dmx"],
    ["sunstrip", "showtec-sunstrip-active-mkii"],
    ["titan", "astera-titan-tube"],
    ["parcan", "generic-par-64"],
    ["birdie", "generic-par-16"],
    ["glitter ball", "generic-mirror-ball-300"],
    ["hazer", "generic-hazer"],
    ["barndoor", "generic-barn-door"],
  ])("finds %s", (text, key) => {
    expect(first(text)).toBe(key);
  });

  it("finds a family by what kind of light it is", () => {
    const keys = searchLibrary("moving head", 100).map((f) => f.key);
    expect(keys).toContain("generic-moving-spot");
    expect(keys).toContain("robe-megapointe");
    expect(searchLibrary("leko", 100).length).toBeGreaterThan(20);
    expect(searchLibrary("nothing like this")).toEqual([]);
    expect(searchLibrary("")).toHaveLength(50);
  });
});
