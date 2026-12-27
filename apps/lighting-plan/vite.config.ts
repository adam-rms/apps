import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Builds the lighting plan editor's page files into dist/, which scripts/release.mjs sends to AdamRMS as
// the version's pages.
//
// A page runs in a sandbox with no network, so everything must be in the bundle, as text: no
// fonts, images or other files it would fetch.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [react()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    modulePreload: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      // jsPDF only loads these to turn HTML or other SVG libraries into a PDF, which the editor
      // never does, so they're left out of the page's files.
      external: ["html2canvas", "dompurify", "canvg"],
    },
  },
});
