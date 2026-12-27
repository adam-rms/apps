const INCH = 0.0254;
const FOOT = 0.3048;

/**
 * Reads a length a person typed, such as -40cm, 0.28m, 190mm, -1'-6" or 6",
 * and gives it in metres. Gives undefined for anything without a unit, since a
 * bare number could be metres or feet.
 */
export function parseTypedLength(
  typed: string | undefined,
): number | undefined {
  const value = (typed ?? "").trim();
  if (!value) return undefined;

  const metric = /^(-?\d*\.?\d+)\s*(mm|cm|m)$/i.exec(value);
  if (metric) {
    const unit = metric[2].toLowerCase();
    return (
      Number(metric[1]) * (unit === "mm" ? 0.001 : unit === "cm" ? 0.01 : 1)
    );
  }

  // Feet and inches: 1'-6", -1'-0", 2', 6" and 0-6" (feet, then inches).
  const imperial =
    /^(-)?\s*(?:(\d*\.?\d+)\s*(?:'|-))?\s*-?\s*(?:(\d*\.?\d+)\s*")?$/.exec(
      value,
    );
  if (
    imperial &&
    (imperial[2] !== undefined || imperial[3] !== undefined) &&
    /['"]/.test(value)
  ) {
    const metres =
      Number(imperial[2] ?? 0) * FOOT + Number(imperial[3] ?? 0) * INCH;
    return imperial[1] ? -metres : metres;
  }
  return undefined;
}

export const POINTS_PER_METRE_AT_1_TO_1 = 72 / INCH;
