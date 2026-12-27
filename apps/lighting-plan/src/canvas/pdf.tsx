// The plan as a PDF: one sheet at the page's size, drawn to its scale as lines and text, not as
// a picture, so it stays sharp at any size and its lengths can be measured.
//
// It's made from the same SVG the editor shows (PlanDrawing.tsx). jsPDF's own Helvetica is used
// for text, so no font has to be loaded.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { jsPDF } from "jspdf";
import "svg2pdf.js";
import type { PlanDocument } from "../model";
import { PlanDrawing, planTransform } from "./PlanDrawing";
import { Sheet } from "./Sheet";
import { sheet, type Layout } from "./layout";

const PREFIX = "print-";

/** The sheet as an SVG element whose user units are millimetres of the plan. */
export function PrintedSheet({
  plan,
  layout,
  number,
  images,
}: PrintSheet & {
  images?: Readonly<Record<string, string>>;
}) {
  const { centre, widthMm, heightMm } = sheet(plan, layout);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={widthMm}
      height={heightMm}
      viewBox={`${centre.x - widthMm / 2} ${-centre.y - heightMm / 2} ${widthMm} ${heightMm}`}
    >
      <g transform={planTransform}>
        <PlanDrawing
          plan={plan}
          layout={layout}
          idPrefix={PREFIX}
          images={images}
          print
        />
        <Sheet
          plan={plan}
          layout={layout}
          symbolPrefix={`${PREFIX}symbol-`}
          images={images}
          number={number}
        />
      </g>
    </svg>
  );
}

/** Sheets a plan can be fitted to, short side first, in millimetres. */
export const FIT_PAPER = { A4: [210, 297], A3: [297, 420] } as const;

/** One page of a PDF: a plan seen through one of its sheets. */
export interface PrintSheet {
  /** The plan with this sheet's page as its `page`. */
  plan: PlanDocument;
  layout: Layout;
  /** Such as "2 of 3", for the title block, where the plan has several sheets. */
  number?: string;
}

/** Every sheet of a plan, in order, each to be printed in its own layout. */
export function allSheets(plan: PlanDocument): PrintSheet[] {
  const pages = [plan.page, ...plan.sheets.map((sheet) => sheet.page)];
  return pages.map((page, index) => ({
    plan: { ...plan, page },
    layout: page.layout,
    number: pages.length > 1 ? `${index + 1} of ${pages.length}` : undefined,
  }));
}

/** Draws sheets into a PDF, a page each, and returns its bytes. */
export async function planPdf(
  sheets: PrintSheet[],
  images?: Readonly<Record<string, string>>,
  /** A smaller sheet to fit each on, such as A4 for a desk printer. Not at scale. */
  fitTo?: keyof typeof FIT_PAPER,
): Promise<ArrayBuffer> {
  const size = ({ plan }: PrintSheet) => {
    const { widthPaperMm: width, heightPaperMm: height } = plan.page;
    const wide = width > height;
    const [short, long] = fitTo ? FIT_PAPER[fitTo] : [0, 0];
    const pageWidth = fitTo ? (wide ? long : short) : width;
    const pageHeight = fitTo ? (wide ? short : long) : height;
    return { width, height, wide, pageWidth, pageHeight };
  };
  const first = size(sheets[0]);
  const doc = new jsPDF({
    unit: "mm",
    format: [first.pageWidth, first.pageHeight],
    orientation: first.wide ? "landscape" : "portrait",
    compress: true,
  });
  doc.setProperties({ title: sheets[0].plan.name, creator: "AdamRMS" });

  // svg2pdf reads the elements' attributes from the page, so each is drawn out of sight first.
  const holder = document.createElement("div");
  holder.style.cssText =
    "position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden";
  document.body.appendChild(holder);
  const root = createRoot(holder);
  try {
    for (const [index, printed] of sheets.entries()) {
      const { width, height, wide, pageWidth, pageHeight } = size(printed);
      if (index > 0)
        doc.addPage([pageWidth, pageHeight], wide ? "landscape" : "portrait");
      const shrink = Math.min(pageWidth / width, pageHeight / height);
      flushSync(() =>
        root.render(<PrintedSheet {...printed} images={images} />),
      );
      await doc.svg(holder.firstElementChild!, {
        x: (pageWidth - width * shrink) / 2,
        y: (pageHeight - height * shrink) / 2,
        width: width * shrink,
        height: height * shrink,
      });
    }
  } finally {
    root.unmount();
    holder.remove();
  }
  return doc.output("arraybuffer");
}

/** Offers a file to the browser to save. */
export function download(data: ArrayBuffer, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
