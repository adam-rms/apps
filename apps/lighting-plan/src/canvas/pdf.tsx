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
  images,
}: {
  plan: PlanDocument;
  layout: Layout;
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
        <Sheet plan={plan} layout={layout} symbolPrefix={`${PREFIX}symbol-`} />
      </g>
    </svg>
  );
}

/** Draws the plan's sheet into a PDF and returns its bytes. */
export async function planPdf(
  plan: PlanDocument,
  layout: Layout,
  images?: Readonly<Record<string, string>>,
): Promise<ArrayBuffer> {
  const { widthPaperMm: width, heightPaperMm: height } = plan.page;
  const doc = new jsPDF({
    unit: "mm",
    format: [width, height],
    orientation: width > height ? "landscape" : "portrait",
    compress: true,
  });
  doc.setProperties({ title: plan.name, creator: "AdamRMS" });

  // svg2pdf reads the elements' attributes from the page, so it's drawn out of sight first.
  const holder = document.createElement("div");
  holder.style.cssText =
    "position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden";
  document.body.appendChild(holder);
  const root = createRoot(holder);
  try {
    flushSync(() =>
      root.render(<PrintedSheet plan={plan} layout={layout} images={images} />),
    );
    await doc.svg(holder.firstElementChild!, { x: 0, y: 0, width, height });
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
