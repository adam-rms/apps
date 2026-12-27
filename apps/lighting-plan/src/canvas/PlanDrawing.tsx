// The plan as SVG. The editor shows this, and the PDF is made from the same elements, so what's
// printed is what was on screen.
//
// Everything here is drawn in the plan's own frame: millimetres, y up the page. Whoever shows it
// wraps it in a group that flips y (see `planTransform`), and text flips itself back so it reads
// the right way up. Sizes given on paper, such as line weights and text, are multiplied by the
// sheet's scale to get millimetres in the plan.
//
// Only attributes style the drawing, never CSS: the PDF is made from the attributes alone.
import { PLAN_FONT_FAMILY } from "../font";
import { fieldText, heightText, labelText } from "./cells";
import {
  noteBox,
  positionNames,
  textCorners,
  textLines,
  textWidth,
} from "./texts";
import { memo, useMemo, type ReactNode } from "react";
import type {
  Backdrop,
  Fixture,
  FixtureType,
  LabelSlot,
  Layer,
  Note,
  PlanDocument,
  Point,
  Position,
  Shape,
  Stroke,
} from "../model";
import { add, angleOf, distance, rotate } from "./geometry";
import { gelColour, isDark } from "./gels";
import { placeOf } from "./labels";
import { movedLabels } from "./labelPlaces";
import { withDimensionEnds } from "./arrange";
import { formatLength, type Units } from "./units";
import {
  fixturePlace,
  positionPath,
  positionsById,
  sheet,
  shownIn,
  type Layout,
} from "./layout";

export const FONT = PLAN_FONT_FAMILY;
const GREY = "#adb5bd";
export const SELECTED = "#228be6";

/** The transform that puts the plan's frame, y up, into an SVG's, y down. */
export const planTransform = "scale(1 -1)";

interface Look {
  /** The sheet's scale: 50 for 1:50. */
  scale: number;
  /** Millimetres in the plan that are comfortable to hit on screen. Not set for print. */
  hitMm?: number;
  units: Units;
  /** Whether fixtures are filled with their gel's colour. */
  colourFill: boolean;
}

const points = (path: Point[]) => path.map((p) => `${p.x},${p.y}`).join(" ");

const strokeProps = (stroke: Stroke, look: Look, colour?: string) => ({
  stroke: colour ?? stroke.colour,
  strokeWidth: stroke.widthPaperMm * look.scale,
  strokeDasharray: stroke.dashPaperMm.length
    ? stroke.dashPaperMm.map((n) => n * look.scale).join(" ")
    : undefined,
});

/** Text the right way up at a point of the plan. `rotation` is anticlockwise. */
function PlanText({
  at,
  rotation = 0,
  size,
  anchor = "middle",
  bold,
  italic,
  colour = "#000000",
  children,
}: {
  at: Point;
  rotation?: number;
  size: number;
  anchor?: "start" | "middle" | "end";
  bold?: boolean;
  italic?: boolean;
  colour?: string;
  children: string;
}) {
  const lines = textLines(children);
  return (
    <text
      transform={`translate(${at.x} ${at.y}) scale(1 -1) rotate(${-rotation})`}
      fontFamily={FONT}
      fontSize={size}
      fontWeight={bold ? "bold" : "normal"}
      fontStyle={italic ? "italic" : "normal"}
      textAnchor={anchor}
      fill={colour}
      stroke="none"
    >
      {lines.map((line, i) => (
        // 0.35 of the size down puts the middle of a line on the point, and the lines are spread
        // evenly above and below it.
        <tspan
          key={i}
          x={0}
          y={size * (0.35 + (i - (lines.length - 1) / 2) * 1.2)}
        >
          {line}
        </tspan>
      ))}
    </text>
  );
}

// --- Positions ---

/**
 * The lines across a truss or a ladder seen from above: rungs a width apart, or a zigzag between
 * the two sides for a truss.
 */
function bracing(path: Point[], width: number, zigzag: boolean): string {
  let d = "";
  for (let i = 0; i + 1 < path.length; i++) {
    const length = distance(path[i], path[i + 1]);
    const bays = Math.max(1, Math.round(length / Math.max(width, 1)));
    const angle = angleOf(path[i], path[i + 1]);
    const across = (along: number, side: number) => {
      const p = add(path[i], rotate({ x: along, y: side }, angle));
      return `${p.x} ${p.y}`;
    };
    for (let bay = 0; bay <= bays; bay++) {
      const along = (length * bay) / bays;
      d += `M${across(along, -width / 2)}L${across(along, width / 2)}`;
      if (zigzag && bay < bays)
        d += `L${across((length * (bay + 1)) / bays, -width / 2)}`;
    }
  }
  return d;
}

/**
 * Marks across a position every `every` millimetres, counted from where it crosses the centre
 * line if it does, or from its start.
 */
function ruler(path: Point[], every: number, reach: number): string {
  const first = path[0];
  const last = path[path.length - 1];
  const length = distance(first, last);
  const angle = angleOf(first, last);
  // How far along the centre line is, for a position that runs across the stage.
  const zero =
    Math.abs(last.x - first.x) > 1
      ? ((0 - first.x) / (last.x - first.x)) * length
      : 0;
  let d = "";
  const from = Math.ceil(-zero / every);
  for (
    let n = from;
    zero + n * every <= length + 0.01 && n - from < 2000;
    n++
  ) {
    const along = zero + n * every;
    // Every fifth mark is longer.
    const half = n % 5 === 0 ? reach * 1.6 : reach;
    const a = add(first, rotate({ x: along, y: -half }, angle));
    const b = add(first, rotate({ x: along, y: half }, angle));
    d += `M${a.x} ${a.y}L${b.x} ${b.y}`;
  }
  return d;
}

const PositionView = memo(function PositionView({
  position,
  path,
  layout,
  part,
  look,
  grey,
  selected,
}: {
  position: Position;
  path: Point[];
  layout: Layout;
  part: "line" | "names";
  look: Look;
  grey: boolean;
  selected: boolean;
}) {
  const colour = selected ? SELECTED : grey ? GREY : position.stroke.colour;
  // Each name sits on a white patch, so a bar or fixture behind it doesn't run through it.
  const names = positionNames(position, layout, look.units, look.scale).map(
    (name, i) => {
      const [a, , c] = textCorners(name);
      const pad = name.size * 0.2;
      return (
        <g key={i}>
          <rect
            x={a.x - pad}
            y={a.y - pad}
            width={c.x - a.x + pad * 2}
            height={c.y - a.y + pad * 2}
            fill="#ffffff"
            stroke="none"
          />
          <PlanText
            at={name.at}
            size={name.size}
            anchor={name.anchor}
            bold={name.bold}
            italic={name.italic}
            colour={colour}
          >
            {name.text}
          </PlanText>
        </g>
      );
    },
  );

  const width = Math.max(position.widthMm, 0.35 * look.scale);
  const thin = 0.3 * look.scale;
  const framed = position.kind === "truss" || position.kind === "ladder";
  const spot = Math.max(position.widthMm, 1.5 * look.scale);
  // Names are drawn in a pass of their own, over the layer's bars and fixtures.
  if (part === "names") return <g data-id={position.id}>{names}</g>;
  return (
    <g data-id={position.id}>
      {path.length === 1 ? (
        position.kind === "floor" ? (
          <rect
            x={path[0].x - spot}
            y={path[0].y - spot}
            width={spot * 2}
            height={spot * 2}
            fill="#ffffff"
            {...strokeProps(position.stroke, look, colour)}
          />
        ) : (
          <g>
            <circle
              cx={path[0].x}
              cy={path[0].y}
              r={spot}
              fill="#ffffff"
              {...strokeProps(position.stroke, look, colour)}
            />
            {position.kind === "boom" && (
              <path
                d={`M${path[0].x - spot} ${path[0].y}h${spot * 2}M${path[0].x} ${path[0].y - spot}v${spot * 2}`}
                fill="none"
                stroke={colour}
                strokeWidth={thin}
              />
            )}
          </g>
        )
      ) : framed ? (
        <g>
          <polyline
            points={points(path)}
            fill="none"
            stroke={colour}
            strokeWidth={width}
            strokeLinejoin="round"
          />
          <polyline
            points={points(path)}
            fill="none"
            stroke="#ffffff"
            strokeWidth={Math.max(width - thin * 2, 0)}
            strokeLinejoin="round"
          />
          <path
            d={bracing(path, width, position.kind === "truss")}
            fill="none"
            stroke={colour}
            strokeWidth={thin}
          />
        </g>
      ) : (
        // A bar is a line of an even weight on paper, never as heavy as its real width at a
        // small scale, so it doesn't overpower the fixtures hung on it.
        <polyline
          points={points(path)}
          fill="none"
          stroke={colour}
          strokeWidth={Math.min(width, 0.5 * look.scale)}
          strokeLinecap="butt"
          strokeLinejoin="round"
        />
      )}
      {position.rulerEveryMm && path.length > 1 && (
        <path
          d={ruler(path, position.rulerEveryMm, width / 2 + 1.5 * look.scale)}
          fill="none"
          stroke={colour}
          strokeWidth={thin}
        />
      )}
      {look.hitMm !== undefined && path.length > 1 && (
        <polyline
          points={points(path)}
          fill="none"
          stroke="#000000"
          strokeOpacity={0}
          strokeWidth={Math.max(width, look.hitMm)}
        />
      )}
    </g>
  );
});

// --- Fixtures ---

export { labelText };

function LabelFrame({
  frame,
  at,
  size,
  text,
  look,
  colour,
}: {
  frame: LabelSlot["frame"];
  at: Point;
  size: number;
  text: string;
  look: Look;
  colour: string;
}) {
  if (frame === "none") return null;
  // Helvetica's digits are about 0.56 of the size wide.
  const half = Math.max(size * 0.85, text.length * size * 0.28 + size * 0.35);
  const style = {
    fill: "#ffffff",
    stroke: colour,
    strokeWidth: 0.18 * look.scale,
  };
  if (frame === "circle")
    return <circle cx={at.x} cy={at.y} r={half} {...style} />;
  if (frame === "box")
    return (
      <rect
        x={at.x - half}
        y={at.y - size * 0.85}
        width={half * 2}
        height={size * 1.7}
        {...style}
      />
    );
  const corners = [0, 60, 120, 180, 240, 300].map((angle) =>
    add(at, rotate({ x: half * 1.1, y: 0 }, angle)),
  );
  return <polygon points={points(corners)} {...style} />;
}

const FixtureView = memo(function FixtureView({
  fixture,
  type,
  x,
  y,
  rotation,
  symbolId,
  moved,
  height,
  look,
  grey,
  selected,
}: {
  /** Its height as a label writes it: see heightText. */
  height: string;
  /** Its labels written beside its symbol, where they'd hide it: see labelPlaces.ts. */
  moved: Partial<Record<LabelSlot["field"], Point>> | undefined;
  fixture: Fixture;
  type: FixtureType | undefined;
  x: number;
  y: number;
  rotation: number;
  symbolId: string;
  look: Look;
  grey: boolean;
  selected: boolean;
}) {
  const colour = selected
    ? SELECTED
    : grey || !fixture.inUse
      ? GREY
      : "#000000";
  const at = { x, y };
  const fill =
    fixture.fill ??
    (look.colourFill && fixture.inUse && !grey
      ? gelColour(fixture.colour)
      : null) ??
    "#ffffff";
  const dark = fill.startsWith("#") && fill.length === 7 && isDark(fill);
  return (
    <g data-id={fixture.id}>
      <use
        href={`#${symbolId}`}
        transform={`translate(${x} ${y}) rotate(${rotation})`}
        fill={fill}
        stroke={colour}
      />
      {type?.labels.map((slot) => {
        const text =
          slot.field === "height" ? height : fieldText(fixture, slot.field);
        if (!text || fixture.hiddenLabels.includes(slot.field)) return null;
        const size = slot.sizePaperMm * look.scale;
        const wide = textWidth(text, size, slot.bold);
        const offset =
          fixture.labelOffsets[slot.field] ??
          moved?.[slot.field] ??
          slot.offset;
        const where = add(at, rotate(offset, rotation));
        const inside =
          !!type && placeOf(type, { ...slot, offset }) === "inside";
        return (
          <g key={slot.field}>
            <LabelFrame
              frame={slot.frame}
              at={where}
              size={size}
              text={text}
              look={look}
              colour={colour}
            />
            {inside && slot.frame === "none" && (
              // A patch of the fixture's own fill, so the symbol's lines don't run through it.
              <rect
                x={where.x - wide / 2 - size * 0.1}
                y={where.y - size * 0.45}
                width={wide + size * 0.2}
                height={size * 0.9}
                fill={fill}
                stroke="none"
              />
            )}
            <PlanText
              at={where}
              size={size}
              bold={slot.bold}
              italic={slot.italic}
              colour={
                // White on a dark symbol, for a plain label written inside it.
                dark && !selected && slot.frame === "none" && inside
                  ? "#ffffff"
                  : colour
              }
            >
              {text}
            </PlanText>
          </g>
        );
      })}
    </g>
  );
});

/** A plain lantern, drawn for a fixture whose type has gone from the plan. */
const UNKNOWN_SYMBOL = "M-150 -200 H150 V200 H-150 Z";

function Symbols({
  types,
  prefix,
  look,
}: {
  types: FixtureType[];
  prefix: string;
  look: Look;
}) {
  const weight = 0.25 * look.scale;
  return (
    <defs>
      <g id={`${prefix}unknown`}>
        <path d={UNKNOWN_SYMBOL} strokeWidth={weight} />
      </g>
      {types.map((type) => (
        <g key={type.id} id={prefix + type.id}>
          <path d={type.symbol.path} strokeWidth={weight} />
          {type.symbol.detailPath && (
            <path
              d={type.symbol.detailPath}
              fill="none"
              strokeWidth={weight * 0.6}
            />
          )}
        </g>
      ))}
    </defs>
  );
}

// --- The set, notes and backdrops ---

function arrowHead(tip: Point, from: Point, size: number) {
  const back = angleOf(tip, from);
  return points([
    tip,
    add(tip, rotate({ x: size, y: 0 }, back + 20)),
    add(tip, rotate({ x: size, y: 0 }, back - 20)),
  ]);
}

/** The two ends of a dimension's own line, which sits `offsetMm` to the left of from-to. */
export function dimensionLine(shape: Extract<Shape, { kind: "dimension" }>) {
  const off = rotate(
    { x: 0, y: shape.offsetMm },
    angleOf(shape.from, shape.to),
  );
  return { a: add(shape.from, off), b: add(shape.to, off) };
}

const ShapeView = memo(function ShapeView({
  shape,
  look,
  grey,
  selected,
}: {
  shape: Shape;
  look: Look;
  grey: boolean;
  selected: boolean;
}) {
  const colour = selected ? SELECTED : grey ? GREY : undefined;
  const style = {
    ...strokeProps(shape.stroke, look, colour),
    fill: shape.fill && !grey ? shape.fill : "none",
    opacity: shape.opacity === 1 ? undefined : shape.opacity,
  };
  const hit = look.hitMm !== undefined && {
    fill: "none",
    stroke: "#000000",
    strokeOpacity: 0,
    strokeWidth: Math.max(look.hitMm, style.strokeWidth),
  };
  const draw = (extra: object) => {
    switch (shape.kind) {
      case "polyline":
        return shape.closed ? (
          <polygon points={points(shape.points)} {...extra} />
        ) : (
          <polyline points={points(shape.points)} {...extra} />
        );
      case "rectangle":
        return (
          <rect
            x={-shape.widthMm / 2}
            y={-shape.heightMm / 2}
            width={shape.widthMm}
            height={shape.heightMm}
            transform={`translate(${shape.at.x} ${shape.at.y}) rotate(${shape.rotation})`}
            {...extra}
          />
        );
      case "ellipse":
        return (
          <ellipse
            rx={shape.radiusXMm}
            ry={shape.radiusYMm}
            transform={`translate(${shape.at.x} ${shape.at.y}) rotate(${shape.rotation})`}
            {...extra}
          />
        );
      case "path":
        return <path d={shape.d} {...extra} />;
      case "dimension": {
        const { a, b } = dimensionLine(shape);
        // The line itself, and a short line out to it from each point measured.
        return (
          <path
            d={`M${a.x} ${a.y}L${b.x} ${b.y}M${shape.from.x} ${shape.from.y}L${a.x} ${a.y}M${shape.to.x} ${shape.to.y}L${b.x} ${b.y}`}
            {...extra}
            fill="none"
          />
        );
      }
    }
  };
  const heads: ReactNode[] = [];
  if (shape.kind === "polyline" && shape.arrows !== "none") {
    const p = shape.points;
    const size = 3 * look.scale;
    const head = { fill: style.stroke, stroke: "none" };
    if (shape.arrows !== "end")
      heads.push(
        <polygon key="s" points={arrowHead(p[0], p[1], size)} {...head} />,
      );
    if (shape.arrows !== "start")
      heads.push(
        <polygon
          key="e"
          points={arrowHead(p[p.length - 1], p[p.length - 2], size)}
          {...head}
        />,
      );
  }
  let length: ReactNode = null;
  if (shape.kind === "dimension") {
    const { a, b } = dimensionLine(shape);
    const size = shape.sizePaperMm * look.scale;
    const head = { fill: style.stroke, stroke: "none" };
    heads.push(
      <polygon key="s" points={arrowHead(a, b, size)} {...head} />,
      <polygon key="e" points={arrowHead(b, a, size)} {...head} />,
    );
    // Written above the line, reading left to right or bottom to top.
    let angle = angleOf(a, b);
    if (angle > 90 || angle <= -90) angle += 180;
    const up = rotate({ x: 0, y: size * 0.8 }, angle);
    length = (
      <PlanText
        at={add({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, up)}
        rotation={angle}
        size={size}
        colour={style.stroke}
      >
        {formatLength(Math.round(distance(shape.from, shape.to)), look.units)}
      </PlanText>
    );
  }
  return (
    <g data-id={shape.id}>
      {draw(style)}
      {length}
      {hit && draw(hit)}
      {heads}
    </g>
  );
});

const NoteView = memo(function NoteView({
  note,
  look,
  grey,
  selected,
}: {
  note: Note;
  look: Look;
  grey: boolean;
  selected: boolean;
}) {
  return (
    <g data-id={note.id}>
      {note.background && (
        <polygon
          points={noteBox(note, look.scale)
            .map((corner) => `${corner.x},${corner.y}`)
            .join(" ")}
          fill={grey ? GREY : note.background}
          fillOpacity={grey ? 0.35 : 1}
          stroke="none"
        />
      )}
      <PlanText
        at={note.at}
        rotation={note.rotation}
        size={note.sizePaperMm * look.scale}
        anchor={
          note.align === "left"
            ? "start"
            : note.align === "right"
              ? "end"
              : "middle"
        }
        bold={note.bold}
        italic={note.italic}
        colour={selected ? SELECTED : grey ? GREY : note.colour}
      >
        {note.text}
      </PlanText>
    </g>
  );
});

const BackdropView = memo(function BackdropView({
  backdrop,
  image,
  look,
  selected,
}: {
  backdrop: Backdrop;
  /** The picture as a `data:` address, once it's loaded. */
  image: string | undefined;
  look: Look;
  selected: boolean;
}) {
  const box = {
    x: -backdrop.widthMm / 2,
    y: -backdrop.heightMm / 2,
    width: backdrop.widthMm,
    height: backdrop.heightMm,
  };
  return (
    <g
      data-id={backdrop.id}
      transform={`translate(${backdrop.at.x} ${backdrop.at.y}) rotate(${backdrop.rotation}) scale(1 -1)`}
    >
      {image && (
        <image
          href={image}
          preserveAspectRatio="none"
          opacity={backdrop.opacity}
          {...box}
        />
      )}
      {(selected || (!image && look.hitMm !== undefined)) && (
        <rect
          fill="none"
          stroke={selected ? SELECTED : GREY}
          strokeWidth={0.25 * look.scale}
          strokeDasharray={`${2 * look.scale} ${2 * look.scale}`}
          {...box}
        />
      )}
    </g>
  );
});

// --- The whole plan ---

export interface PlanDrawingProps {
  plan: PlanDocument;
  layout: Layout;
  /** Put before every id in the drawing, so two drawings on one page don't clash. */
  idPrefix: string;
  selection?: ReadonlySet<string>;
  /** Backdrop pictures as `data:` addresses, by file. */
  images?: Readonly<Record<string, string>>;
  /** Millimetres in the plan that are comfortable to hit. Leave it out for print. */
  hitMm?: number;
  /** For print: leaves out layers that aren't printed. */
  print?: boolean;
}

const NONE: ReadonlySet<string> = new Set();

/** Everything on the plan, layer by layer, first at the back. */
export function PlanDrawing({
  plan,
  layout,
  idPrefix,
  selection = NONE,
  images = {},
  hitMm,
  print = false,
}: PlanDrawingProps) {
  const scale = sheet(plan, layout).scale;
  // Kept the same object between draws, so what hasn't changed isn't drawn again.
  const shapes = useMemo(() => withDimensionEnds(plan, layout), [plan, layout]);
  const units = plan.page.units;
  const { colourFill } = plan.page;
  const look = useMemo<Look>(
    () => ({ scale, hitMm, units, colourFill }),
    [scale, hitMm, units, colourFill],
  );
  const positions = positionsById(plan);
  const types = new Map(plan.fixtureTypes.map((type) => [type.id, type]));
  const symbolPrefix = `${idPrefix}symbol-`;
  const labelsMoved = movedLabels(plan, layout);

  const drawLayer = (layer: Layer) => {
    if (!layer.visible || (print && !layer.printed)) return null;
    const on = <T extends { layerId: string }>(list: T[]) =>
      list.filter((item) => item.layerId === layer.id);
    const grey = layer.greyed;
    return (
      <g key={layer.id} data-layer={layer.id}>
        {on(plan.backdrops)
          .filter((backdrop) => shownIn(backdrop, layout))
          .map((backdrop) => (
            <BackdropView
              key={backdrop.id}
              backdrop={backdrop}
              image={images[backdrop.file.fileUuid]}
              look={look}
              selected={selection.has(backdrop.id)}
            />
          ))}
        {on(shapes)
          .filter((shape) => shownIn(shape, layout))
          .map((shape) => (
            <ShapeView
              key={shape.id}
              shape={shape}
              look={look}
              grey={grey}
              selected={selection.has(shape.id)}
            />
          ))}
        {on(plan.positions).map((position) => (
          <PositionView
            key={position.id}
            position={position}
            path={positionPath(position, layout)}
            layout={layout}
            part="line"
            look={look}
            grey={grey}
            selected={selection.has(position.id)}
          />
        ))}
        {on(plan.fixtures).map((fixture) => {
          const drawn = fixturePlace(fixture, layout, positions);
          const type = types.get(fixture.typeId);
          return (
            <FixtureView
              key={fixture.id}
              fixture={fixture}
              type={type}
              x={drawn.at.x}
              y={drawn.at.y}
              rotation={drawn.rotation}
              symbolId={symbolPrefix + (type ? type.id : "unknown")}
              moved={labelsMoved.get(fixture.id)}
              height={heightText(fixture, plan)}
              look={look}
              grey={grey}
              selected={selection.has(fixture.id)}
            />
          );
        })}
        {on(plan.positions).map((position) => (
          <PositionView
            key={`${position.id}-names`}
            position={position}
            path={positionPath(position, layout)}
            layout={layout}
            part="names"
            look={look}
            grey={grey}
            selected={selection.has(position.id)}
          />
        ))}
        {on(plan.notes)
          .filter((note) => shownIn(note, layout))
          .map((note) => (
            <NoteView
              key={note.id}
              note={note}
              look={look}
              grey={grey}
              selected={selection.has(note.id)}
            />
          ))}
      </g>
    );
  };

  return (
    <g>
      <Symbols types={plan.fixtureTypes} prefix={symbolPrefix} look={look} />
      {plan.layers.map(drawLayer)}
    </g>
  );
}

export { PlanText };
export type { Look };
