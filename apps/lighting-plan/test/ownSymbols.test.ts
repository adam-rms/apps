import { describe, expect, it } from "vitest";
import { fixtureTypeSchema, type Shape } from "../src/model";
import { pathBounds } from "../src/canvas/geometry";
import {
  fixtureTypeFromOwn,
  MAX_PATH_CHARACTERS,
  ownSymbolSchema,
  savedBytes,
  searchOwnSymbols,
  sizeOf,
  symbolPaths,
  withHangingPoint,
  withWidth,
  type OwnSymbol,
} from "../src/ownSymbols/model";
import { symbolFromShapes } from "../src/ownSymbols/fromShapes";
import { parsePathData, writePathData } from "../src/ownSymbols/paths";
import { readSvgShapes, SvgImportError } from "../src/ownSymbols/svg";

const svg = (body: string) =>
  `<?xml version="1.0"?><!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 200">${body}</svg>`;
const symbol = (over: Partial<OwnSymbol> = {}): OwnSymbol =>
  ownSymbolSchema.parse({
    id: "s1",
    name: "House special",
    path: "M-100 -200L100 -200L100 200L-100 200Z",
    ...over,
  });

describe("reading path data", () => {
  it("writes every kind of command as M, L, C and Z", () => {
    const d = writePathData(
      parsePathData(
        "m10 10 20 0h5v5l-5 5q5 5 10 0t10 0s5 5 10 0a5 5 0 1010 0a5,5 0 0 1 -10,0z M0 0L1 1",
      ),
    );
    expect(d).toMatch(/^[MLCZ0-9 .-]+$/);
    expect(d.startsWith("M10 10L30 10L35 10L35 15L30 20C")).toBe(true);
    expect(d.endsWith("ZM0 0L1 1")).toBe(true);
  });

  it("follows an arc to where it was told to end", () => {
    const [sub] = parsePathData("M0 0A50 50 0 0 1 100 0");
    expect(sub.segments.at(-1)?.to).toEqual({ x: 100, y: 0 });
    // A half circle of radius 50 reaches 50 from its ends' line.
    const box = pathBounds(writePathData([sub]));
    expect(Math.max(Math.abs(box!.y0), Math.abs(box!.y1))).toBeGreaterThan(49);
  });

  it("stops at damage and keeps what came before", () => {
    expect(writePathData(parsePathData("M0 0L10 10Loops"))).toBe("M0 0L10 10");
    expect(parsePathData("nonsense")).toEqual([]);
  });
});

describe("importing an SVG file", () => {
  it("reads the seven kinds of shape", () => {
    const { subpaths, skipped } = readSvgShapes(
      svg(
        `<rect x="0" y="0" width="100" height="200"/><circle cx="50" cy="50" r="20"/>
         <ellipse cx="50" cy="150" rx="30" ry="10"/><line x1="0" y1="0" x2="100" y2="200"/>
         <polyline points="0,0 10,10 20,0"/><polygon points="0,0 10,10 20,0"/>
         <path d="M0 0h10"/><rect x="0" y="0" width="10" height="10" rx="2"/>`,
      ),
    );
    expect(subpaths).toHaveLength(8);
    expect(skipped).toBe(0);
    expect(subpaths.map((s) => s.closed)).toEqual([
      true,
      true,
      true,
      false,
      false,
      true,
      false,
      true,
    ]);
  });

  it("applies transforms, nested", () => {
    const { subpaths } = readSvgShapes(
      svg(
        `<g transform="translate(10 20) scale(2)"><line x1="0" y1="0" x2="5" y2="0" transform="rotate(90)"/></g>`,
      ),
    );
    expect(subpaths[0].start).toEqual({ x: 10, y: 20 });
    expect(subpaths[0].segments[0].to.x).toBeCloseTo(10);
    expect(subpaths[0].segments[0].to.y).toBeCloseTo(30);
  });

  it("keeps only shapes from a file that tries to do more", () => {
    const hostile = svg(
      `<script>alert(1)</script><style>@import url(https://example.com/x.css);</style>
       <image href="https://example.com/track.png" width="10" height="10"/>
       <foreignObject><iframe src="https://example.com"></iframe></foreignObject>
       <a href="javascript:alert(1)"><rect width="5" height="5"/></a>
       <use href="https://example.com/other.svg#x"/><text>hello</text>
       <defs><path id="hidden" d="M0 0L900 900"/></defs>
       <rect x="0" y="0" width="100" height="200" onclick="alert(1)" style="fill:url(https://example.com/f)"/>`,
    );
    const { subpaths, skipped } = readSvgShapes(hostile);
    expect(subpaths).toHaveLength(1);
    expect(skipped).toBe(6);
    const { path, detailPath } = symbolPaths(subpaths, 300, true);
    expect(path + detailPath).toMatch(/^[MLCZ0-9 .-]+$/);
    expect(JSON.stringify(symbol({ path }))).not.toMatch(
      /script|http|alert|onclick|url/,
    );
  });

  it("leaves hidden things out", () => {
    const { subpaths } = readSvgShapes(
      svg(
        `<g display="none"><rect width="5" height="5"/></g><rect width="5" height="5" style="display:none"/><rect width="9" height="9"/>`,
      ),
    );
    expect(subpaths).toHaveLength(1);
  });

  it("says why it can't use a file", () => {
    expect(() => readSvgShapes("<html><body/></html>")).toThrow(SvgImportError);
    expect(() => readSvgShapes("not xml <")).toThrow(SvgImportError);
    expect(() => readSvgShapes(svg("<text>only words</text>"))).toThrow(
      /No shapes/,
    );
    const many = Array.from({ length: 5000 }, (_, i) => `L${i} ${i % 7}`);
    expect(() =>
      readSvgShapes(svg(`<path d="M0 0${many.join("")}"/>`)),
    ).toThrow(/too much detail/);
  });

  it("makes the top of the picture the symbol's front, at the width asked for", () => {
    // A box with a line across its top edge end, in a drawing 100 wide.
    const { subpaths } = readSvgShapes(
      svg(
        `<rect width="100" height="200"/><line x1="0" y1="10" x2="100" y2="10"/>`,
      ),
    );
    const paths = symbolPaths(subpaths, 250, true);
    const size = sizeOf(paths)!;
    expect(size.widthMm).toBeCloseTo(250);
    expect(size.lengthMm).toBeCloseTo(500);
    // It hangs from its middle, and the line near the top is towards +y.
    expect(size.hangFromLeftMm).toBeCloseTo(125);
    expect(paths.detailPath).toBe("M-125 225L125 225");
  });
});

describe("an organisation's own symbol", () => {
  it("can be resized and hung from another point", () => {
    const wide = withWidth(symbol(), 400);
    expect(sizeOf(wide)).toMatchObject({ widthMm: 400, lengthMm: 800 });
    const moved = withHangingPoint(wide, 0, 800);
    const size = sizeOf(moved)!;
    expect(size.widthMm).toBeCloseTo(400);
    expect(size.hangFromLeftMm).toBeCloseTo(0);
    expect(size.hangFromBackMm).toBeCloseTo(800);
    expect(moved.path).toBe("M0 -800L400 -800L400 0L0 0Z");
  });

  it("makes a fixture type a plan accepts, carrying the drawing itself", () => {
    const type = fixtureTypeFromOwn(
      symbol({ assetTypeUuid: "at-1", wattage: 750 }),
      "t1",
    );
    expect(fixtureTypeSchema.parse(type)).toEqual(type);
    expect(type.symbol).toEqual({
      key: "own:s1",
      path: symbol().path,
      detailPath: "",
    });
    expect(type.assetTypeUuid).toBe("at-1");
    expect(type.labels).toHaveLength(1);
    expect(
      fixtureTypeFromOwn(symbol({ category: "staging" }), "t").labels,
    ).toEqual([]);
  });

  it("is found by its name, short name and other names", () => {
    const all = [
      symbol(),
      symbol({
        id: "s2",
        name: "Bubble machine",
        aliases: ["B-200", "bubbles"],
      }),
      symbol({ id: "s3", name: "Bubbles the clown lamp" }),
    ];
    expect(searchOwnSymbols(all, "b200").map((s) => s.id)).toEqual(["s2"]);
    expect(searchOwnSymbols(all, "bubbles")[0].id).toBe("s2");
    expect(searchOwnSymbols(all, "special house").map((s) => s.id)).toEqual([
      "s1",
    ]);
    expect(searchOwnSymbols(all, "")).toHaveLength(3);
    expect(searchOwnSymbols(all, "moving head")).toEqual([]);
  });

  it("always fits in one saved value", () => {
    const biggest = symbol({
      path: "M".padEnd(MAX_PATH_CHARACTERS, "1"),
      detailPath: "M".padEnd(MAX_PATH_CHARACTERS, "1"),
      aliases: Array.from({ length: 30 }, () => "x".repeat(100)),
    });
    expect(savedBytes(biggest)).toBeLessThan(64 * 1024);
  });

  it("refuses a drawing too detailed to keep", () => {
    const many = Array.from({ length: 3900 }, (_, i) => `L${i}.5 ${i % 9}.5`);
    const { subpaths } = readSvgShapes(
      svg(`<path d="M0 0${many.join("")}Z"/>`),
    );
    expect(() => symbolPaths(subpaths, 123456.7, true)).toThrow(
      /too much detail/,
    );
  });
});

describe("a symbol drawn on the plan", () => {
  const drawn = { layerId: "l", groupId: null, shownIn: "both" } as const;
  it("is made from the shapes at the size they were drawn", () => {
    const shapes = [
      {
        ...drawn,
        id: "a",
        kind: "rectangle",
        at: { x: 1000, y: 2000 },
        widthMm: 300,
        heightMm: 500,
        rotation: 0,
      },
      {
        ...drawn,
        id: "b",
        kind: "ellipse",
        at: { x: 1000, y: 2100 },
        radiusXMm: 100,
        radiusYMm: 100,
        rotation: 0,
      },
      {
        ...drawn,
        id: "c",
        kind: "polyline",
        points: [
          { x: 850, y: 1800 },
          { x: 1150, y: 1800 },
        ],
        closed: false,
        arrows: "none",
      },
    ] as unknown as Shape[];
    const paths = symbolFromShapes(shapes);
    expect(sizeOf(paths)).toMatchObject({ widthMm: 300, lengthMm: 500 });
    // Drawn upstage of the middle, so towards the front.
    expect(paths.path).toContain("M-150 -250L150 -250L150 250L-150 250Z");
    expect(paths.detailPath).toBe("M-150 -200L150 -200");
  });

  it("needs something to make it from", () => {
    expect(() => symbolFromShapes([])).toThrow(/Select/);
  });
});
