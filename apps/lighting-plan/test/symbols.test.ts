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
      // A fixture drawn at a typical size, with no figures at all, has nothing to give a source for.
      const figures =
        f.sizeFrom !== "nominal" ||
        f.weightKg !== undefined ||
        f.wattage !== undefined ||
        f.modes !== undefined;
      if (!figures) continue;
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

describe("things that aren't lights", () => {
  // Names as a stock list might have them, each of which should bring up its own symbol first.
  it.each([
    ["E2270SWN 21.5 inch monitor", "aoc-e2270swn"],
    ["SQ7 Mixer", "allen-heath-sq-7"],
    ["Spectra Cyc 100", "altman-spectra-cyc-100"],
    ["iMac", "apple-imac-21-5-2017"],
    ["VE247 Monitor", "asus-ve247"],
    ["AT-HDVS-RX", "atlona-at-hdvs-rx"],
    ["X32 Rack", "behringer-x32-rack"],
    ["FLAT PAR CAN TRI 3W IR", "cameo-flat-par-can-tri-3w"],
    ["ROOT PAR 4", "cameo-root-par-4"],
    [
      "Radio Mic Pouch - Size 2, single, black, with clip",
      "canford-radio-mic-pouch-size-2-black-clip",
    ],
    [
      "Radio Mic Pouch - Size 2, single, white, with ties",
      "canford-radio-mic-pouch-size-2-white-ties",
    ],
    [
      "Radio Mic Pouch - Size 3, single, black, with clip",
      "canford-radio-mic-pouch-size-3-black-clip",
    ],
    ["par lite LED", "coemar-parlite-led-rgb"],
    ["EOS Element Classic", "etc-element-classic"],
    ["Source Four Jr Zoom", "etc-source-four-jr-zoom"],
    ["Source Four Par", "etc-source-four-par-ea"],
    ["Universal Fader Wing 2 x 10", "etc-universal-fader-wing-2x10"],
    ["SIXPAR 200", "elation-sixpar-200"],
    ["Universal Flight Case 1.2m", "flyht-pro-universal-case-120"],
    ["HT231HPB Touchscreen", "hanns-g-ht231hpb"],
    ["Lonestar", "high-end-systems-lonestar"],
    ["MDR DMX Data splitter", "lsc-mdr-dmx-splitter"],
    ["Unique 2.1", "look-solutions-unique-2"],
    ["Viper NT", "look-solutions-viper-nt"],
    ["5-Port Gigabit Switch - GS105Ev2", "netgear-gs105e"],
    ["8-Port PoE+ Gigabit Switch - GS308EP", "netgear-gs308ep"],
    ["GS308 8 Port Gigabit Network Switch", "netgear-gs308"],
    ["MIC-3000LJ Headset Microphone", "pulse-mic-3000lj"],
    ["614SX", "robert-juliat-614sx"],
    ['UE55d6100 55" TV', "samsung-ue55d6100"],
    ["Hui Cyc Flood", "selecon-hui-flood"],
    ["Rama Fresnel", "selecon-rama-150-fresnel"],
    ["BA 70 Rechargeable Battery pack", "sennheiser-ba-70"],
    ["EW-D S1-7 receiver", "sennheiser-ew-d-em"],
    ["EW-D SK base S1-7 digital bodypack transmitter", "sennheiser-ew-d-sk"],
    [
      "EW-D SKM-S S1-7 handheld transmitter (with MMD 835-1 BK capsule)",
      "sennheiser-ew-d-skm-s",
    ],
    ["Half Wave Dipole S", "sennheiser-half-wave-dipole"],
    ["L 70 USB Battery charger", "sennheiser-l-70-usb"],
    ["Sennheiser EW-D ASA Q-R-S", "sennheiser-ew-d-asa"],
    ["Net 2/5 Pocket Node", "showtec-net-2-5-pocket"],
    ["Tour Stage Handrail 1m", "stairville-tour-stage-handrail-1m"],
    ["Tour Stage Handrail 2m", "stairville-tour-stage-handrail-2m"],
    ["Tour Stage Trolley - CargoBox", "stageworx-cargobox"],
    ["Auto Ratchet Strap - 3m", "stairville-auto-ratchet-strap-3m"],
    ["Tour Stage 30cm Leg", "stairville-tour-stage-leg-30"],
    ["Tour Stage 30cm Wheel Leg", "stairville-tour-stage-wheel-leg-30"],
    ["Tour Stage 60cm Leg", "stairville-tour-stage-leg-60"],
    ["Tour Stage Clamp", "stairville-tour-stage-clamp"],
    ["Tour Stage Handrail Clamp", "stairville-tour-stage-handrail-clamp"],
    ["Tour Stage Leg Clamp - 2 legs", "stairville-tour-stage-leg-clamp-2"],
    ["Tour Stage Leg Clamp - 4 legs", "stairville-tour-stage-leg-clamp-4"],
    ["Tour Stage Leg Clamping Piece", "stairville-tour-stage-clamping-piece"],
    ["Tour Stage Platform 1x1m", "stairville-tour-stage-platform-1x1"],
    ["Tour Stage Platform 2x1m", "stairville-tour-stage-platform-2x1"],
    ["Tour Stage Railing Holder", "stairville-tour-stage-railing-holder"],
    ["Cantata F", "strand-cantata-f"],
    ["Coda 500 Flood", "strand-coda-500"],
    ["Quartet F", "strand-quartet-f"],
    ["SL15/32", "strand-sl-15-32"],
    ["Strand SL 10", "strand-sl-10"],
    ["Strand SL 23/50", "strand-sl-23-50"],
    ["RF Rack - 18U", "thon-rack-18u-live-45"],
    ["the t.bone HeadmiKe - O EW", "the-t-bone-headmike-o-ew"],
    ["AU-BT2-DA Bluetooth Dante", "tight-av-au-bt2-da"],
    ["AU-X20-DA", "tight-av-au-x20-da"],
    ["Par64", "generic-par-64"],
    ["ParadisePi - Raspberry Pi & Touchscreen", "paradisepi-touchscreen"],
    ["Short Nose Par64", "generic-par-64-short"],
    ["Delta 18B", "wharfedale-delta-18b"],
    ["Twin 12X", "wharfedale-twin-12x"],
    ["DHR10", "yamaha-dhr10"],
    ["12S-D", "d-b-audiotechnik-12s-d"],
    ["8S", "d-b-audiotechnik-8s"],
  ])("finds %s", (typed, key) => {
    expect(searchLibrary(typed, 1)[0]?.key).toBe(key);
  });

  it("gives them no channel number", () => {
    for (const key of [
      "stairville-tour-stage-platform-2x1",
      "allen-heath-sq-7",
      "sennheiser-ew-d-sk",
    ]) {
      const fixture = SYMBOL_LIBRARY.find((f) => f.key === key)!;
      expect(fixtureTypeFromLibrary(fixture, "t1").labels).toEqual([]);
    }
  });

  it("draws staging at its real size", () => {
    const deck = librarySymbol(
      SYMBOL_LIBRARY.find(
        (f) => f.key === "stairville-tour-stage-platform-2x1",
      )!,
    );
    expect(deck.bounds.maxX - deck.bounds.minX).toBe(2000);
    expect(deck.bounds.maxY - deck.bounds.minY).toBe(1000);
  });
});
