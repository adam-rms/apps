import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import { PROVIDES } from "../src/ai/manifest";
import * as handlers from "../src/ai/handlers";

const path = new URL("../app.json", import.meta.url);

test("app.json lists the functions in src/ai/manifest.ts", () => {
  const app = JSON.parse(readFileSync(path, "utf8"));
  const provides = JSON.parse(JSON.stringify(PROVIDES));
  if (process.env.UPDATE_MANIFEST) {
    app.manifest.provides = provides;
    writeFileSync(path, `${JSON.stringify(app, null, 2)}\n`);
  }
  expect(app.manifest.provides).toEqual(provides);
});

test("every function fits what AdamRMS accepts", () => {
  for (const fn of PROVIDES) {
    expect(fn.name).toMatch(/^[a-z][a-z0-9-]{0,49}$/);
    expect(fn.summary.length).toBeLessThanOrEqual(200);
    expect(fn.description.length).toBeLessThanOrEqual(2000);
    expect(JSON.stringify(fn.input).length).toBeLessThanOrEqual(20_000);
    expect(handlers).toHaveProperty(fn.handler);
    for (const [name, property] of Object.entries(fn.input.properties))
      expect(
        (property as { description?: string }).description,
        `${fn.name}.${name}`,
      ).toBeTruthy();
    // A function that only reads can't be given files to write.
    if (fn.kind === "read")
      expect("files" in fn ? fn.files : "none").not.toBe("read-write");
  }
});
