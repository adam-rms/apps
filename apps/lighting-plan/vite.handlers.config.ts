import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Builds the App's handlers into build/handlers.js, the one file scripts/release.mjs sends to
// AdamRMS as the version's code. A handler file is a single ES module with no imports, so
// everything it uses is bundled into it.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  define: { "process.env.NODE_ENV": '"production"' },
  resolve: { conditions: ["worker", "browser"] },
  build: {
    outDir: "build",
    emptyOutDir: true,
    copyPublicDir: false,
    target: "es2022",
    // A library build keeps its white space unless told otherwise, and AdamRMS limits the size.
    rolldownOptions: { output: { minify: true } },
    lib: {
      entry: "src/ai/handlers.ts",
      formats: ["es"],
      fileName: () => "handlers.js",
    },
  },
});
