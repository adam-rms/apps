import { describe, expect, it } from "vitest";
import { matchLibrarySymbol } from "../src/exchange/lxxplot/librarySymbols";
import type { FixtureType } from "../src/exchange/lxxplot/types";

const type = (
  kind: string,
  name: string,
  fullName = "",
  extra: Partial<FixtureType> = {},
): FixtureType => ({ id: "t", kind, name, fullName, data: {}, ...extra });
const key = (t: FixtureType) => matchLibrarySymbol(t).fixture?.key ?? null;
const channels = (...keys: string[]) => ({
  channels: keys.map((k, offset) => ({
    offset,
    key: k,
    bytes: 1,
    min: 0,
    max: 100,
  })),
});

describe("matchLibrarySymbol", () => {
  it("finds the library's own drawing of a fixture by its name", () => {
    const match = matchLibrarySymbol(
      type("ers", "26 deg", "ETC Source Four 26°", { watts: 575 }),
    );
    expect(match.how).toBe("product");
    expect(match.fixture?.key).toBe("etc-source-four-26");
  });

  it("finds it when the name is written tight, or with more after it", () => {
    expect(key(type("zers", "SL15-32"))).toBe("strand-sl-15-32");
    expect(key(type("fres", "Quartet Fresnel", "Quartet F 230v"))).toBe(
      "strand-quartet-f",
    );
    expect(key(type("zers", "Cantata 11/26"))).toBe("strand-cantata-11-26");
  });

  it("doesn't take a maker's name alone for one of its fixtures", () => {
    const match = matchLibrarySymbol(
      type("fl", "Work light", "Strand Lighting", { watts: 500 }),
    );
    expect(match.how).toBe("generic");
    expect(match.fixture?.key).toBe("generic-flood-500");
  });

  it("finds it with a lens or lamp written after its name", () => {
    expect(key(type("par", "Medium", "Source Four PAR EA M"))).toBe(
      "etc-source-four-par-ea",
    );
  });

  it.each([
    ["rgb", "Colordash Par Quad 18", "chauvet-colordash-par-quad-18"],
    ["rgb", "PAR Quad 7", "chauvet-colordash-par-quad-7"],
    ["rgb", "Colordash Par H12IP", "chauvet-colordash-par-h12ip"],
    ["rgb", "COLORado 2 Quad Zoom", "chauvet-colorado-2-quad-zoom"],
    ["led7s", "CF II 12", "chroma-q-color-force-ii-12"],
    ["fl", "Coda 500", "strand-coda-500"],
    ["fl", "Far Cyc", "colortran-far-cyc"],
    ["zers", "25-50° Source Four J", "etc-source-four-jr-zoom"],
  ])("finds a %s filed as %s", (kind, name, expected) => {
    expect(key(type(kind, name))).toBe(expected);
  });

  it("finds one filed under a catalogue number, with its size in its other name", () => {
    expect(key(type("zers", "ETC42550J", "25-50° Source Four J"))).toBe(
      "etc-source-four-jr-zoom",
    );
    expect(key(type("fl", "Coda II", "Coda 500"))).toBe("strand-coda-500");
  });

  it("doesn't take one size of a family for another", () => {
    const match = matchLibrarySymbol(
      type("led7s", "CF 48", "Color Force II 48 Cyc Optic"),
    );
    expect(match.how).toBe("generic");
  });

  it("takes a type's wattage for the size in a fixture's name", () => {
    const coda = (watts: number) =>
      key(type("fl", "Coda II", "Strand Lighting", { watts }));
    expect(coda(500)).toBe("strand-coda-500");
    expect(coda(1000)).not.toBe("strand-coda-500");
  });

  it("doesn't match a fixture of another class", () => {
    // A fresnel that happens to share a profile's name still gets a fresnel.
    const match = matchLibrarySymbol(
      type("fres", "ETC Source Four 26°", "", { watts: 575 }),
    );
    expect(match.fixture?.category).not.toBe("profile");
  });

  it("falls back to the symbol for the fixture's class", () => {
    expect(key(type("ers", "House profile", "", { watts: 600 }))).toBe(
      "generic-profile-650",
    );
    expect(key(type("zers", "House zoom", "", { watts: 2000 }))).toBe(
      "generic-profile-zoom-2500",
    );
    expect(key(type("fres", "House PC", "", { watts: 1000 }))).toBe(
      "generic-pc-1200",
    );
    expect(key(type("par", "par64mfl", "", { watts: 1000 }))).toBe(
      "generic-par-64",
    );
    expect(key(type("par", "Birdie"))).toBe("generic-par-16");
    expect(key(type("fl", "House cyc", "", { watts: 1500 }))).toBe(
      "generic-cyc-1000",
    );
    expect(key(type("led7s", "House batten"))).toBe("generic-batten-led-1000");
    expect(key(type("rgb", "House LED"))).toBe("generic-par-led");
    expect(key(type("fl", "Hazer"))).toBe("generic-hazer");
    expect(key(type("fl", "Practical"))).toBe("generic-practical");
  });

  it("only calls a fixture a moving light if it has pan or tilt to control", () => {
    expect(
      key(type("cmymvr", "House wash", "", { dmx: channels("mpan", "mtilt") })),
    ).toBe("generic-moving-wash");
    expect(key(type("mover", "House spot"))).toBe("generic-moving-spot");
    expect(
      key(
        type("cmymvr", "House zoom", "", {
          dmx: channels("intensity", "mixRd", "vbeam"),
        }),
      ),
    ).toBe("generic-par-led");
  });

  it("gives nothing when the class isn't clear", () => {
    expect(matchLibrarySymbol(type("fl", "Special"))).toEqual({
      how: "none",
      fixture: null,
    });
    expect(matchLibrarySymbol(type("misc", "Thing")).how).toBe("none");
  });
});
