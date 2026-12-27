// The editor's symbol library: our own drawings of fixtures seen from above, each at its real
// size, with what its maker publishes about it.
import type { FixtureType } from "../model";
import { ALIASES } from "./aliases";
import { BRANDED } from "./branded";
import { drawSymbol, type Drawn } from "./draw";
import { GENERIC } from "./generic";
import { EQUIPMENT } from "./equipment";
import { UNLIT_CATEGORIES, type LibraryFixture } from "./types";

export * from "./types";
export { searchLibrary } from "./search";
export {
  drawSymbol,
  type Drawn,
  type SymbolSpec,
  type SymbolFamily,
} from "./draw";

/** Every fixture in the library, generic symbols first. */
export const SYMBOL_LIBRARY: readonly LibraryFixture[] = [
  ...GENERIC,
  ...BRANDED,
  ...EQUIPMENT,
].map((f) => ({
  ...f,
  aliases: ALIASES[f.key] ?? [],
}));

const byKey = new Map(SYMBOL_LIBRARY.map((f) => [f.key, f]));
const drawn = new Map<string, Drawn>();

export function libraryFixture(key: string): LibraryFixture | undefined {
  return byKey.get(key);
}

/** A library fixture's symbol. Drawn the first time it's asked for. */
export function librarySymbol(fixture: LibraryFixture): Drawn {
  let symbol = drawn.get(fixture.key);
  if (!symbol) {
    symbol = drawSymbol(fixture.draw);
    drawn.set(fixture.key, symbol);
  }
  return symbol;
}

/** A plan's fixture type made from a library fixture, with its channel number inside the symbol. */
export function fixtureTypeFromLibrary(
  fixture: LibraryFixture,
  id: string,
): FixtureType {
  const symbol = librarySymbol(fixture);
  return {
    id,
    name: fixture.name,
    shortName: fixture.shortName,
    manufacturer: fixture.manufacturer,
    wattage: fixture.wattage ?? null,
    weightKg: fixture.weightKg ?? null,
    lamp: fixture.lamp ?? "",
    frameSize: fixture.frameSize ?? "",
    beamAngle: fixture.beamAngle ?? null,
    fieldAngle: fixture.fieldAngle ?? null,
    modes: fixture.modes ?? [],
    symbol: {
      key: fixture.key,
      path: symbol.path,
      detailPath: symbol.detailPath,
    },
    labels: UNLIT_CATEGORIES.includes(fixture.category)
      ? []
      : [
          {
            field: "channel",
            offset: { x: symbol.label.x, y: symbol.label.y },
            frame: "none",
            sizePaperMm: 2.5,
            bold: false,
            italic: false,
          },
        ],
    cells: 1,
    assetTypeUuid: null,
  };
}
