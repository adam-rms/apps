// A report as CSV, for a spreadsheet or another program to read.
import type { Report } from "./reports";

const cell = (value: string) =>
  /[",\r\n]/.test(value) || value !== value.trim()
    ? `"${value.replaceAll('"', '""')}"`
    : value;

/**
 * One header row, then every row of every section. A report in sections gets a first column
 * saying which section each row is from, so the file stays one flat table. Totals rows are left
 * out: whatever reads the file can add up, and a totals row would be read as a fixture.
 */
export function reportToCsv(report: Report): string {
  const headed = report.sections.some((section) => section.heading !== null);
  const lines = [[...(headed ? ["Section"] : []), ...report.columns]];
  for (const section of report.sections)
    for (const row of section.rows)
      lines.push([...(headed ? [section.heading ?? ""] : []), ...row]);
  return lines.map((line) => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
