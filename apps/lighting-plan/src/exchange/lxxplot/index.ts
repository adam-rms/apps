// Opens a .lxxplot lighting plan file as a plan document. FORMAT.md describes the file.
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

/**
 * Reads the text of a .lxxplot file. Throws PlotFormatError or XmlParseError if it isn't one,
 * or is cut short.
 */
export function importLxxplot(
  text: string,
  options: ToPlanOptions = {},
): ToPlanResult {
  return toPlan(parsePlot(text), options);
}
