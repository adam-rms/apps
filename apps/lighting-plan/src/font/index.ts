// The font everything on a plan is written in: on screen, in the PDF, on a public link and in
// the picture the App's functions draw. It comes with the App, so a plan reads the same whatever
// fonts the computer showing it has.
//
// It is Arimo, which has Helvetica's widths, so text on plans made before the App carried its
// own font sits where it did.
import type { jsPDF } from "jspdf";
import { BOLD, BOLD_ITALIC, ITALIC, REGULAR } from "./faces";

/** The font's name, in CSS and in a PDF. */
export const PLAN_FONT = "Arimo";
/** What text on a plan is set in: the App's own font, then the nearest thing on the computer. */
export const PLAN_FONT_FAMILY = `${PLAN_FONT}, Helvetica, Arial, sans-serif`;

const FACES = [
  { data: REGULAR, weight: "normal", style: "normal" },
  { data: BOLD, weight: "bold", style: "normal" },
  { data: ITALIC, weight: "normal", style: "italic" },
  { data: BOLD_ITALIC, weight: "bold", style: "italic" },
] as const;

const bytes = (base64: string) =>
  Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));

let loading: Promise<void> | undefined;

/**
 * Gives the page the font. A page can't fetch a font file, so each face is handed to the browser
 * as bytes. Text drawn before it's ready is drawn again by the browser once it is.
 */
export function loadPlanFont(): Promise<void> {
  loading ??= Promise.all(
    FACES.map(async ({ data, weight, style }) => {
      const face = new FontFace(PLAN_FONT, bytes(data).buffer, {
        weight,
        style,
      });
      document.fonts.add(await face.load());
    }),
  ).then(
    () => undefined,
    // Without it, text falls back to the computer's own font, as it did before.
    () => undefined,
  );
  return loading;
}

/** Puts the font in a PDF, so its text is drawn in it and reads the same anywhere. */
export function usePlanFont(doc: jsPDF): void {
  for (const { data, weight, style } of FACES) {
    const file = `${PLAN_FONT}-${weight}-${style}.ttf`;
    doc.addFileToVFS(file, data);
    doc.addFont(
      file,
      PLAN_FONT,
      weight === "bold" ? (style === "italic" ? "bolditalic" : "bold") : style,
    );
  }
  doc.setFont(PLAN_FONT, "normal");
}
