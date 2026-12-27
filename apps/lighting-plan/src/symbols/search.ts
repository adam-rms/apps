// Finds library fixtures by what someone types into the fixture picker.
import { SYMBOL_LIBRARY } from "./index";
import type { LibraryFixture } from "./types";

/** Lower case, accents off, and anything that isn't a letter or a digit turned into a space. */
const words = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const squash = (s: string) => s.replace(/ /g, "");

interface Indexed {
  fixture: LibraryFixture;
  name: string;
  /** Every name it goes by, most telling first: name, short name, aliases, then its maker. */
  terms: string[];
  all: string;
}

let index: Indexed[] | null = null;
const indexed = () =>
  (index ??= SYMBOL_LIBRARY.map((fixture) => {
    const terms = [
      fixture.name,
      fixture.shortName,
      ...fixture.aliases,
      fixture.manufacturer,
    ]
      .map(words)
      .filter(Boolean);
    return { fixture, name: terms[0], terms, all: terms.join(" ") };
  }));

/** How well one fixture answers a search. 0 means not at all. */
function score(entry: Indexed, query: string, tokens: string[]): number {
  const tight = squash(query);
  let best = 0;
  entry.terms.forEach((term, i) => {
    // A name counts for more than an alias, and an alias for more than a word shared by a family.
    const weight = i === 0 ? 3 : i === 1 ? 2.5 : 2;
    const termTight = squash(term);
    let s = 0;
    if (term === query || termTight === tight) s = 100;
    else if (term.startsWith(query) || termTight.startsWith(tight)) s = 60;
    else if (` ${term}`.includes(` ${query}`)) s = 45;
    else if (tight.length >= 3 && termTight.includes(tight)) s = 30;
    best = Math.max(best, s * weight);
  });
  if (best) return best;
  // Otherwise every word typed must begin a word somewhere among its names, in any order.
  const all = ` ${entry.all}`;
  if (tokens.every((t) => all.includes(` ${t}`)))
    return (
      20 + (tokens.every((t) => ` ${entry.name}`.includes(` ${t}`)) ? 10 : 0)
    );
  return 0;
}

/**
 * The library's fixtures that match what was typed, best first. Capitals, spacing and
 * punctuation don't matter: "mac viper", "MacViper" and "viper" all find the MAC Viper Profile.
 * An empty search gives the whole library, in its own order.
 */
export function searchLibrary(text: string, limit = 50): LibraryFixture[] {
  const query = words(text);
  if (!query) return SYMBOL_LIBRARY.slice(0, limit);
  const tokens = query.split(" ");
  return indexed()
    .map((entry, order) => ({
      entry,
      order,
      score: score(entry, query, tokens),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((r) => r.entry.fixture);
}
