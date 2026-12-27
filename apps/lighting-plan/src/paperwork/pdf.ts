// A report as a PDF, ready to print: the same table as on screen, with the plan's details at the
// top of every page. It uses the PDF library the plan's own PDF is made with, and the plan's own
// font, which is put in the file.
import { jsPDF } from "jspdf";
import { autoTable, type CellInput, type RowInput } from "jspdf-autotable";
import { PLAN_FONT, usePlanFont } from "../font";
import type { PlanDocument } from "../model";
import type { Report } from "./reports";

export const PAPERS = {
  a4: { label: "A4", size: [210, 297] },
  a3: { label: "A3", size: [297, 420] },
  letter: { label: "US Letter", size: [215.9, 279.4] },
} as const;

export interface PdfOptions {
  paper: keyof typeof PAPERS;
  landscape: boolean;
}

const MARGIN = 12;
const HEADER = 20;

export function reportToPdf(
  report: Report,
  plan: PlanDocument,
  options: PdfOptions,
): ArrayBuffer {
  const [short, long] = PAPERS[options.paper].size;
  const doc = new jsPDF({
    unit: "mm",
    format: [short, long],
    orientation: options.landscape ? "landscape" : "portrait",
  });
  usePlanFont(doc);
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const { info } = plan;

  const bold = (cells: string[]): RowInput =>
    cells.map((content, index): CellInput => ({
      content,
      styles: {
        fontStyle: "bold",
        halign: report.numeric.includes(index) ? "right" : "left",
      },
    }));
  const body: RowInput[] = [];
  for (const section of report.sections) {
    if (section.heading !== null)
      body.push([
        {
          content: section.heading,
          colSpan: report.columns.length,
          styles: { fontStyle: "bold", fillColor: [235, 235, 235] },
        },
      ]);
    body.push(...section.rows);
    if (section.footer) body.push(bold(section.footer));
  }
  if (report.footer) body.push(bold(report.footer));
  if (body.length === 0)
    body.push([
      { content: "Nothing to list.", colSpan: report.columns.length },
    ]);

  autoTable(doc, {
    head: [bold(report.columns)],
    body,
    margin: {
      top: MARGIN + HEADER,
      right: MARGIN,
      bottom: MARGIN + 6,
      left: MARGIN,
    },
    theme: "grid",
    styles: {
      font: PLAN_FONT,
      fontSize: 8,
      cellPadding: 1.2,
      textColor: 0,
      lineColor: 160,
      lineWidth: 0.1,
      overflow: "linebreak",
    },
    headStyles: { fillColor: 0, textColor: 255, fontStyle: "bold" },
    columnStyles: Object.fromEntries(
      report.numeric.map((index) => [index, { halign: "right" }]),
    ),
    rowPageBreak: "avoid",
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setTextColor(0);
    doc.setFont(PLAN_FONT, "bold").setFontSize(14);
    doc.text(report.title, MARGIN, MARGIN + 5);
    doc.setFont(PLAN_FONT, "normal").setFontSize(9);
    doc.text(
      [info.show || plan.name, info.venue].filter(Boolean).join(", "),
      MARGIN,
      MARGIN + 11,
    );
    const right = [
      info.designer,
      [info.revision, info.date].filter(Boolean).join(", "),
    ].filter(Boolean);
    doc.text(right, width - MARGIN, MARGIN + 5, { align: "right" });
    doc.setFontSize(8);
    doc.text(plan.name, MARGIN, height - MARGIN);
    doc.text(`Page ${page} of ${pages}`, width - MARGIN, height - MARGIN, {
      align: "right",
    });
  }
  return doc.output("arraybuffer");
}
