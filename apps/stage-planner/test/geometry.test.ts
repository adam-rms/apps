import { describe, expect, it } from "vitest";
import { fitView } from "../src/lib/geometry";

const stage = { x0: 0, y0: 0, x1: 800, y1: 500 };

describe("fitView", () => {
  it.each([
    ["a wide drawing area", 1000, 700],
    ["an area narrower than two full margins", 60, 600],
    ["an area shorter than two full margins", 600, 90],
  ])("shows the whole stage, centred, in %s", (_, width, height) => {
    const { s, tx, ty } = fitView(stage, width, height);
    expect(s).toBeGreaterThan(0);
    expect(tx).toBeGreaterThanOrEqual(0);
    expect(ty).toBeGreaterThanOrEqual(0);
    expect(tx + 800 * s).toBeLessThanOrEqual(width);
    expect(ty + 500 * s).toBeLessThanOrEqual(height);
    expect(tx + 400 * s).toBeCloseTo(width / 2);
    expect(ty + 250 * s).toBeCloseTo(height / 2);
  });

  it("keeps an 80 pixel margin when there's room", () => {
    expect(fitView(stage, 1000, 2000).tx).toBeCloseTo(80);
  });
});
