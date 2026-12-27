// Chooses the editor's own symbol for a fixture type read from a .lxxplot file. The file's own
// drawing of the type is never used: only its names, its kind and its wattage.
import {
  libraryFixture,
  searchLibrary,
  SYMBOL_LIBRARY,
  UNLIT_CATEGORIES,
  type LibraryFixture,
  type SymbolCategory,
} from "../../symbols";
import type * as Parsed from "./types";

/**
 * How a type's symbol was found: "product" is the library's drawing of that very fixture,
 * "generic" its symbol for that class of fixture, and "none" means nothing fitted.
 */
export interface SymbolMatch {
  how: "product" | "generic" | "none";
  fixture: LibraryFixture | null;
}

const tight = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

/** The library categories a file's kind of fixture can be. A kind not listed here can be any. */
const CATEGORIES: Record<string, SymbolCategory[]> = {
  ers: ["profile", "followspot"],
  zers: ["profile", "followspot"],
  cmers: ["profile"],
  cmzers: ["profile"],
  fres: ["fresnel", "pc"],
  par: ["par"],
  strip: ["batten", "flood"],
  led7s: ["batten", "flood"],
  mover: ["moving"],
};

/** Every name a library fixture goes by, and its name without its maker in front. */
const namesOf = (fixture: LibraryFixture) => {
  const names = [fixture.name, fixture.shortName, ...fixture.aliases]
    .map(tight)
    .filter(Boolean);
  const maker = tight(fixture.manufacturer);
  if (maker && names[0]?.startsWith(maker) && names[0].length > maker.length)
    names.push(names[0].slice(maker.length));
  return names;
};

/** How many library fixtures go by each name. One shared by several, such as "hazer", names a class, not a fixture. */
let shared: Map<string, number> | null = null;
const fixturesNamed = (name: string) => {
  if (!shared) {
    shared = new Map();
    for (const fixture of SYMBOL_LIBRARY)
      for (const each of new Set(namesOf(fixture)))
        shared.set(each, (shared.get(each) ?? 0) + 1);
  }
  return shared.get(name) ?? 0;
};

/**
 * The library's own drawing of this fixture, if a name only it goes by is the type's name, or
 * one contains the other and the shorter is long enough not to be a coincidence.
 */
function product(type: Parsed.FixtureType): LibraryFixture | null {
  const allowed = CATEGORIES[type.kind];
  for (const typed of [type.fullName, type.name]) {
    const query = tight(typed ?? "");
    if (query.length < 3) continue;
    // The search wants every word typed to be found, so a name with more on the end, such as a
    // lens or a voltage, finds nothing. Search again with words taken off the end.
    const typedWords = (typed ?? "").trim().split(/\s+/);
    const candidates = new Set<LibraryFixture>();
    for (
      let count = typedWords.length;
      count >= Math.min(2, typedWords.length);
      count--
    )
      for (const found of searchLibrary(
        typedWords.slice(0, count).join(" "),
        10,
      ))
        candidates.add(found);
    // A fixture's full name typed without its last words, such as its wattage, is still that
    // fixture if no other's name starts the same way.
    if (query.length >= 12) {
      const starting = SYMBOL_LIBRARY.filter(
        (fixture) =>
          fixture.manufacturer && tight(fixture.name).startsWith(query),
      );
      if (
        starting.length === 1 &&
        !UNLIT_CATEGORIES.includes(starting[0].category) &&
        (!allowed || allowed.includes(starting[0].category))
      )
        return starting[0];
    }
    for (const candidate of candidates) {
      if (!candidate.manufacturer) continue;
      if (UNLIT_CATEGORIES.includes(candidate.category)) continue;
      if (allowed && !allowed.includes(candidate.category)) continue;
      // A family's name fits every size in it, so the size must agree too: every number in the
      // library fixture's name has to be somewhere in the type's names or be its wattage.
      const numbers: string[] =
        `${type.name} ${type.fullName ?? ""} ${type.watts ?? ""}`.match(
          /\d+/g,
        ) ?? [];
      if (
        (candidate.name.match(/\d+/g) ?? []).some((n) => !numbers.includes(n))
      )
        continue;
      const sure = namesOf(candidate)
        .filter((name) => fixturesNamed(name) === 1)
        .some(
          (name) =>
            name === query ||
            (name.length >= 6 && query.includes(name)) ||
            // Part of a name counts only with a number in it, such as "Cantata 11/26": a
            // maker's name alone is part of every one of its fixtures' names.
            (query.length >= 6 && /\d/.test(query) && name.includes(query)),
        );
      if (sure) return candidate;
    }
  }
  return null;
}

/** The key of the generic symbol for this class of fixture, or null if its class isn't clear. */
function genericKey(type: Parsed.FixtureType): string | null {
  const names = `${type.name} ${type.fullName ?? ""}`.toLowerCase();
  const watts = type.watts ?? 0;

  if (/\bhaze/.test(names)) return "hazer";
  if (/\b(smoke|fog)/.test(names)) return "smoke-machine";
  if (/mirror ?ball/.test(names)) return "mirror-ball-500";
  if (/\bstrobe/.test(names)) return "strobe";
  if (/follow ?spot/.test(names)) return "followspot";
  if (/\bpractical/.test(names)) return "practical";
  if (/\bprojector/.test(names)) return "projector";

  switch (type.kind) {
    case "ers":
      return watts > 0 && watts <= 650 ? "profile-650" : "profile-750";
    case "zers":
      if (watts > 1500) return "profile-zoom-2500";
      return watts > 0 && watts <= 650
        ? "profile-zoom-650"
        : "profile-zoom-1200";
    case "cmers":
      return "profile-led";
    case "cmzers":
      return "profile-led-zoom";
    case "fres": {
      const family = /\bpc\b|prism|pebble/.test(names) ? "pc" : "fresnel";
      if (watts > 2500 && family === "fresnel") return "fresnel-5000";
      if (watts > 1200) return `${family}-2000`;
      return watts > 0 && watts <= 650 ? `${family}-650` : `${family}-1200`;
    }
    case "par":
      if (/\b56\b|par ?56/.test(names)) return "par-56";
      if (/\b36\b|par ?36|pin ?spot/.test(names)) return "par-36";
      if (/\b16\b|par ?16|birdie/.test(names)) return "par-16";
      if (/64/.test(names))
        return /short/.test(names) ? "par-64-short" : "par-64";
      return watts > 0 && watts <= 750 ? "par-die-cast" : "par-64";
    case "fl":
      if (/\bcyc/.test(names)) return "cyc-1000";
      // A flood is also what people call anything that isn't something else, so ask for a sign.
      if (watts > 0 || /flood/.test(names))
        return watts > 500 ? "flood-1000" : "flood-500";
      return null;
    case "strip":
      return "batten-4";
    case "led7s":
      return /\bcyc/.test(names) ? "cyc-led" : "batten-led-1000";
    case "mover":
    case "cmymvr":
      // Filed as a moving light, but with no pan or tilt to control: a colour-mixing wash that zooms.
      if (
        type.dmx &&
        !type.dmx.channels.some((c) => c.key === "mpan" || c.key === "mtilt")
      )
        return "par-led";
      if (/\bwash/.test(names)) return "moving-wash";
      if (/\bbeam/.test(names)) return "moving-beam";
      if (/\bprofile/.test(names)) return "moving-profile";
      return "moving-spot";
    case "rgb":
    case "rgba":
    case "led7":
      return /\bflat/.test(names) ? "par-led-flat" : "par-led";
    default:
      return null;
  }
}

/**
 * A type is sometimes made from another class's entry and renamed, such as a fresnel drawn from
 * a profile. Where its name says plainly what it is, that wins over the kind it was filed under.
 */
function kindFromName(type: Parsed.FixtureType): string {
  const names = `${type.name} ${type.fullName ?? ""}`.toLowerCase();
  const profile = ["ers", "zers", "cmers", "cmzers"].includes(type.kind);
  if (profile && /\b(fresnel|pc)\b/.test(names)) return "fres";
  if (type.kind === "fres" && /\bprofile\b/.test(names)) return "zers";
  if (!type.kind && /\bpar ?\d\d\b/.test(names)) return "par";
  return type.kind;
}

/** Whether two names share a word that could name a fixture: four letters or more, and not a class of fixture. */
function shareWord(a: string, b: string): boolean {
  const words = (s: string) =>
    (s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(
      (word) =>
        !/^(fresnel|profile|flood|spot|wash|beam|zoom|light|lighting|short|long)$/.test(
          word,
        ),
    );
  const inB = new Set(words(b));
  return words(a).some((word) => inB.has(word));
}

export function matchLibrarySymbol(file: Parsed.FixtureType): SymbolMatch {
  // A key drawn by hand says what the type is. Its own names count only if they agree.
  const named = file.keyName
    ? { ...file, name: file.keyName, fullName: file.keyName }
    : file;
  const type = { ...named, kind: kindFromName(named) };
  const exact =
    product(type) ??
    (file.keyName &&
    shareWord(file.keyName, `${file.name} ${file.fullName ?? ""}`)
      ? product({ ...file, kind: type.kind })
      : null);
  if (exact) return { how: "product", fixture: exact };
  const key = genericKey(type);
  const generic = key ? libraryFixture(`generic-${key}`) : undefined;
  if (generic) return { how: "generic", fixture: generic };
  return { how: "none", fixture: null };
}
