// Makes a symbol from shapes drawn on a plan with the editor's own line, rectangle and ellipse
// tools. The plan and a symbol both have y running away from the viewer, so nothing is turned over.
import type { Shape } from "../model";
import {
  boundsOf,
  ellipse,
  parsePathData,
  type Pt,
  type Subpath,
} from "./paths";
import { symbolPaths } from "./model";

const turned = (p: Pt, degrees: number): Pt => {
  const r = (degrees * Math.PI) / 180;
  return {
    x: p.x * Math.cos(r) - p.y * Math.sin(r),
    y: p.x * Math.sin(r) + p.y * Math.cos(r),
  };
};

function subpathsOf(shape: Shape): Subpath[] {
  switch (shape.kind) {
    case "polyline":
      return [
        {
          start: shape.points[0],
          segments: shape.points
            .slice(1)
            .map((to) => ({ kind: "L" as const, to })),
          closed: shape.closed,
        },
      ];
    case "rectangle": {
      const w = shape.widthMm / 2;
      const h = shape.heightMm / 2;
      const corners = [
        { x: -w, y: -h },
        { x: w, y: -h },
        { x: w, y: h },
        { x: -w, y: h },
      ].map((corner) => {
        const p = turned(corner, shape.rotation);
        return { x: shape.at.x + p.x, y: shape.at.y + p.y };
      });
      return [
        {
          start: corners[0],
          segments: corners.slice(1).map((to) => ({ kind: "L" as const, to })),
          closed: true,
        },
      ];
    }
    case "ellipse":
      return [
        ellipse(shape.at, shape.radiusXMm, shape.radiusYMm, shape.rotation),
      ];
    case "path":
      return parsePathData(shape.d);
    case "dimension":
      return [];
  }
}

/** How many of these shapes can be part of a symbol. A dimension can't. */
export const drawableShapes = (shapes: Shape[]) =>
  shapes.filter((shape) => shape.kind !== "dimension");

/**
 * A symbol's paths from shapes on a plan, at the size they were drawn, hanging from the middle.
 * Its front is upstage as it was drawn, which is the way a fixture with no rotation faces.
 */
export function symbolFromShapes(shapes: Shape[]) {
  const subpaths = drawableShapes(shapes).flatMap(subpathsOf);
  const box = boundsOf(subpaths);
  if (!box || box.maxX - box.minX <= 0)
    throw new Error("Select some lines, rectangles or ellipses first.");
  return symbolPaths(subpaths, box.maxX - box.minX, false);
}
