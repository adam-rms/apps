import { defineConfig } from "vitest/config";

// Every App's tests, in one run. Apps with pages test them in their own build instead.
export default defineConfig({
  test: {
    include: ["apps/*/test/**/*.test.ts"],
  },
});
