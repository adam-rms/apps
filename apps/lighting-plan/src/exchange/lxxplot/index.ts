// Opens a .lxxplot lighting plan file as a plan document.
import { librarySymbol } from "../../symbols";
import { matchLibrarySymbol, type SymbolMatch } from "./librarySymbols";
import { parsePlot } from "./parsePlot";
import { toPlan, type ToPlanOptions, type ToPlanResult } from "./toPlan";

export { PlotFormatError } from "./parsePlot";
export { XmlParseError } from "./xml";
export type {
  ImportedSymbol,
  PendingBackdrop,
  ToPlanOptions,
  ToPlanResult,
} from "./toPlan";

/** How one of the file's fixture types came to its symbol. */
export interface ImportedTypeSymbol {
  typeId: string;
  name: string;
  /** How many fixtures on the plan are of this type. */
  fixtures: number;
  how: SymbolMatch["how"];
  /** The library symbol's key, or null for the plain outline. */
  symbolKey: string | null;
}

export interface ImportResult extends ToPlanResult {
  /** One for each fixture type the plan's fixtures use. */
  symbols: ImportedTypeSymbol[];
}

/**
 * Reads the text of a .lxxplot file. Each fixture type is drawn with the symbol library's own
 * symbol for it: that very fixture's where the library has it, or else the one for its class.
 * A type nothing fits is drawn as a plain outline and named in `warnings`.
 *
 * Throws PlotFormatError or XmlParseError if the text isn't such a file, or is cut short.
 */
export function importLxxplot(
  text: string,
  options: ToPlanOptions = {},
): ImportResult {
  const parsed = parsePlot(text);
  const matches = new Map<string, SymbolMatch>();
  const result = toPlan(parsed, {
    chooseSymbol: (type) => {
      const match = matchLibrarySymbol(type);
      matches.set(type.id, match);
      if (!match.fixture) return undefined;
      const drawn = librarySymbol(match.fixture);
      return {
        key: match.fixture.key,
        path: drawn.path,
        detailPath: drawn.detailPath,
        manufacturer: match.how === "product" ? match.fixture.manufacturer : "",
      };
    },
    ...options,
  });

  // Counted from the plan, which leaves out a hand-made key's own fixtures.
  const used = new Map<string, number>();
  for (const fixture of result.plan.fixtures)
    used.set(fixture.typeId, (used.get(fixture.typeId) ?? 0) + 1);
  const symbols: ImportedTypeSymbol[] = result.plan.fixtureTypes.flatMap(
    (type) => {
      const match = matches.get(type.id);
      const fixtures = used.get(type.id) ?? 0;
      return match && fixtures > 0
        ? [
            {
              typeId: type.id,
              name: type.name,
              fixtures,
              how: match.how,
              symbolKey: match.fixture?.key ?? null,
            },
          ]
        : [];
    },
  );

  const plain = symbols.filter((symbol) => symbol.how === "none");
  if (plain.length > 0 && !options.chooseSymbol)
    result.warnings.push(
      `The symbol library has nothing for ${plain
        .map((symbol) => `"${symbol.name}"`)
        .join(
          ", ",
        )}, so ${plain.length === 1 ? "it's" : "they're"} drawn as a plain box.`,
    );
  return { ...result, symbols };
}
