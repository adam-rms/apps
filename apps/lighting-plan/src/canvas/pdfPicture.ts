// Turns a page of a PDF, such as a venue's ground plan, into a picture the plan can use as a
// backdrop.
//
// A page has no web workers, no WebAssembly and no network, so the PDF is read on the page's own
// thread, with nothing fetched: fonts a PDF doesn't carry are drawn with the browser's own. Scanned pages
// stored as JPEG 2000 or JBIG2 need WebAssembly to decode, so those come out blank.
import { getDocument } from "pdfjs-dist";
// @ts-expect-error The reading half ships no types. Only its presence matters here.
import * as reader from "pdfjs-dist/build/pdf.worker.mjs";

// The library looks here for its reading half before it tries to start a worker.
(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = reader;

/** The longest side of the picture made, in pixels. Enough to read a ground plan zoomed in. */
const LONGEST = 4000;

/**
 * Draws one page of a PDF as a picture's `data:` address, a PNG unless asked for a JPEG. `pages` is how many the PDF has, and `width`
 * and `height` are the picture's size in pixels.
 * Throws if the file can't be read as a PDF.
 */
export async function pdfPagePicture(
  data: ArrayBuffer,
  pageNumber = 1,
  /** "jpeg" makes a scanned drawing a fraction of the size, at no loss a reader would see. */
  as: "png" | "jpeg" = "png",
): Promise<{ address: string; pages: number; width: number; height: number }> {
  const loading = getDocument({
    data: new Uint8Array(data),
    useWorkerFetch: false,
    useWasm: false,
    useSystemFonts: true,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
  });
  try {
    const pdf = await loading.promise;
    const page = await pdf.getPage(Math.min(pageNumber, pdf.numPages));
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: LONGEST / Math.max(size.width, size.height),
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport, background: "#ffffff" }).promise;
    return {
      address:
        as === "jpeg"
          ? canvas.toDataURL("image/jpeg", 0.85)
          : canvas.toDataURL("image/png"),
      pages: pdf.numPages,
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    await loading.destroy();
  }
}
