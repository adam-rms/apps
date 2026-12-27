// Lengths as people read and type them. The plan stores millimetres whatever it shows.
export type Units = "metric" | "imperial";

const INCH = 25.4;
const FOOT = 304.8;

const trim = (n: number, places: number) => String(Number(n.toFixed(places)));

/** "2400 mm", or 7' 10 1/2" to the nearest half inch. */
export function formatLength(mm: number, units: Units): string {
  if (units === "metric") return `${trim(mm, 1)} mm`;
  const halves = Math.round(Math.abs(mm) / (INCH / 2));
  const feet = Math.floor(halves / 24);
  const inches = Math.floor((halves % 24) / 2);
  const half = halves % 2 ? " 1/2" : "";
  const sign = mm < 0 && halves ? "-" : "";
  return `${sign}${feet}' ${inches}${half}"`;
}

/** A height for a position's name, such as "6.5 m" or 21' 4". */
export function formatHeight(mm: number, units: Units): string {
  return units === "metric"
    ? `${trim(mm / 1000, 2)} m`
    : formatLength(mm, units);
}

const UNIT_MM: Record<string, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  "'": FOOT,
  ft: FOOT,
  feet: FOOT,
  foot: FOOT,
  '"': INCH,
  in: INCH,
  inch: INCH,
  inches: INCH,
};

/**
 * Reads a typed length as millimetres: "2400", "2.4m", "30 cm", "8'", `7' 10 1/2"` or "8ft 6in".
 * A number on its own is millimetres on a metric plan and feet on an imperial one. Returns null
 * for anything else.
 */
export function parseLength(text: string, units: Units): number | null {
  let rest = text.trim().toLowerCase().replace(/,/g, ".");
  if (!rest) return null;
  const negative = rest.startsWith("-");
  if (negative) rest = rest.slice(1).trim();
  const part =
    /^(\d+(?:\.\d+)?|\.\d+)(?:\s+(\d+)\/(\d+))?\s*(mm|cm|m|'|ft|feet|foot|"|in|inch|inches)?\s*/;
  let total = 0;
  let parts = 0;
  let last: number | undefined;
  while (rest) {
    const found = part.exec(rest);
    if (!found) return null;
    const [whole, number, over, under, unit] = found;
    let value = Number(number);
    if (over) {
      if (!Number(under)) return null;
      value += Number(over) / Number(under);
    }
    // Inches may follow feet with no mark: 8' 6.
    const each = unit
      ? UNIT_MM[unit]
      : last === FOOT
        ? INCH
        : parts === 0
          ? units === "metric"
            ? 1
            : FOOT
          : undefined;
    if (!each) return null;
    total += value * each;
    last = each;
    parts++;
    rest = rest.slice(whole.length);
  }
  return negative ? -total : total;
}

/** A position's name as it's written on the plan, with its height where that's known. */
export function positionNameText(
  position: {
    name: string;
    z: number | null;
    zBottom?: number | null;
    heightShown?: boolean;
  },
  units: Units,
): string {
  if (position.z === null || position.heightShown === false)
    return position.name;
  const top = formatHeight(position.z, units);
  // A boom or ladder with a known bottom reads "Boom SL (1.2 m to 3 m)".
  return position.zBottom == null
    ? `${position.name} (${top})`
    : `${position.name} (${formatHeight(position.zBottom, units)} to ${top})`;
}
