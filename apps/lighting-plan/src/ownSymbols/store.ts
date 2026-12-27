// Where an organisation's own symbols are kept: the App's own values (`storage.app`), which
// every member of the organisation shares, one value for each symbol.
//
// AdamRMS holds 64 KB in a value and 1 MB across all of an App's values. A symbol's two paths
// are at most 20,000 characters each, so one always fits in a value. Most are 1 to 3 KB, which
// is room for a few hundred. Detailed imports are bigger: at the 40 KB a symbol can reach, about
// 25 fit. The same 1 MB also holds the organisation's custom report layouts.
import { adamrms, AdamRMSError, errorMessage } from "../bridge";
import { ownSymbolSchema, type OwnSymbol } from "./model";

const PREFIX = "symbol:";

export interface StoredSymbol {
  symbol: OwnSymbol;
  /** To pass back when saving, so one member never writes over another's change. */
  version: number;
}

/** Every symbol the organisation has saved, by name. Ones this version can't read are left out. */
export async function loadOwnSymbols(): Promise<StoredSymbol[]> {
  const { keys } = await adamrms().storage.app.list({ prefix: PREFIX });
  const loaded = await Promise.all(
    keys.map(async ({ key }) => {
      const stored = await adamrms().storage.app.get(key);
      const parsed = ownSymbolSchema.safeParse(stored.value);
      return parsed.success && stored.version !== null
        ? { symbol: parsed.data, version: stored.version }
        : null;
    }),
  );
  return loaded
    .filter((x): x is StoredSymbol => x !== null)
    .sort((a, b) => a.symbol.name.localeCompare(b.symbol.name));
}

/** Saves a new symbol (`version` null) or a changed one. */
export async function saveOwnSymbol(
  symbol: OwnSymbol,
  version: number | null,
): Promise<StoredSymbol> {
  const saved = await adamrms().storage.app.put(PREFIX + symbol.id, symbol, {
    ifVersion: version,
  });
  return { symbol, version: saved.version };
}

export async function deleteOwnSymbol(stored: StoredSymbol): Promise<void> {
  await adamrms().storage.app.delete(PREFIX + stored.symbol.id, {
    ifVersion: stored.version,
  });
}

/** What to tell the member when saving or deleting a symbol failed. */
export function storeErrorMessage(error: unknown, doing: "save" | "delete") {
  if (error instanceof AdamRMSError && error.code === "CONFLICT")
    return "Someone else changed this symbol. Close this, then open it again to see their change.";
  if (
    error instanceof AdamRMSError &&
    /too (large|big)|limit|quota|size/i.test(`${error.code} ${error.message}`)
  )
    return "There's no room left for more symbols. Delete one you don't use, or import a simpler drawing.";
  return `Couldn't ${doing} the symbol. ${errorMessage(error)}`;
}
