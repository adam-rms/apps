// The drawing surface: shows a plan, moves the view round it and edits it with the pointer.
//
// The view is a centre in the plan and a zoom. While a pan or zoom gesture is going on, the SVG
// that's already drawn is only moved and stretched as a picture (a CSS transform), which costs
// nothing however much is on the plan. It's drawn again, sharp, when the gesture ends.
//
// An edit is tried out on a copy of the plan while the pointer is down (`preview`), and handed
// to `onChange` once, when it's let go, so it's one step to undo.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  fixtureSchema,
  positionSchema,
  shapeSchema,
  uid,
  type FixtureField,
  type PlanDocument,
  type Point,
} from "../model";
import {
  moveItems,
  nearestPosition,
  nextPositionName,
  rotateItems,
  withGroups,
  editableIds,
} from "./edit";
import {
  add,
  angleOf,
  boxFrom,
  boxOf,
  distance,
  inBox,
  rotate,
  snapTo,
  sub,
  type Box,
} from "./geometry";
import {
  fixturePlace,
  planPoints,
  positionPath,
  positionsById,
  shapePoints,
  sheet,
  shownIn,
  type Layout,
} from "./layout";
import { flushSync } from "react-dom";
import { checkSpacing } from "../paperwork/spacing";
import { positionNames, textCorners, textWidth } from "./texts";
import { drawnOffset } from "./labels";
import { FONT, PlanDrawing, SELECTED, labelText } from "./PlanDrawing";
import { anchorNear, dimensionEnds, itemPoints } from "./arrange";
import { Sheet } from "./Sheet";

export type Tool =
  | "select"
  | "pan"
  | "position"
  | "fixture"
  | "line"
  | "rectangle"
  | "ellipse"
  | "note"
  | "dimension"
  | "measure";

export interface View {
  /** The point of the plan at the middle of the canvas. */
  cx: number;
  cy: number;
  /** Screen pixels to a millimetre of the plan. */
  k: number;
}

export interface CanvasProps {
  plan: PlanDocument;
  layout: Layout;
  tool: Tool;
  /** The fixture type the fixture tool places. */
  typeId: string | null;
  /** The layer new things go on. */
  layerId: string;
  /** Millimetres between grid lines, and what things snap to. 0 turns the grid off. */
  gridMm: number;
  selection: string[];
  onSelect: (ids: string[]) => void;
  /** A finished change, with a few words for what it was. */
  onChange: (next: PlanDocument, label: string) => void;
  /** The note tool was used at a point: the editor asks for its text. */
  onNote: (at: Point) => void;
  /** The measure tool was dragged between two points of the plan. */
  onMeasure?: (from: Point, to: Point) => void;
  /** A note was opened to change its text. */
  onEditNote: (id: string) => void;
  readOnly: boolean;
  /** Open maintenance jobs on fixtures' assets, by fixture id, marked on the drawing. */
  faults?: ReadonlyMap<string, Fault[]>;
  images?: Readonly<Record<string, string>>;
  /** Which sheet of the plan is shown, such as "2 of 3", for the title block. */
  sheetNumber?: string;
  /** Changes whenever the view should fit the sheet again. */
  fitKey: unknown;
  /** Changes whenever the view should move to show the selection, if it's out of sight. */
  revealKey?: unknown;
  zoomRef?: React.RefObject<((factor: number) => void) | null>;
}
import { FaultBadges } from "../adamrms/FaultBadges";
import type { Fault } from "../adamrms/faults";

const MIN_K = 0.002;
const MAX_K = 8;
const PREFIX = "canvas-";
/** How close, in screen pixels, a fixture has to be dragged to a position to snap onto it. */
const SNAP_PX = 14;
/** A fixture within this many millimetres of a position hangs on it. */
const ON_POSITION_MM = 60;

type Drag =
  | { kind: "pan"; pointer: number; from: Point; view: View }
  | { kind: "pinch"; view: View; gap: number; mid: Point }
  | {
      kind: "move";
      ids: string[];
      start: Point;
      /** Where the thing that was grabbed is drawn, if it's a fixture: that's what snaps. */
      fixtureAt: Point | null;
      moved: boolean;
      /** The id to drop from the selection if this turns out to be a click, not a drag. */
      toggle: string | null;
    }
  | { kind: "rotate"; id: string; centre: Point; from: number }
  | { kind: "point"; id: string; index: number }
  /** A corner of a rectangle or ellipse is dragged, and the corner opposite stays put. */
  | { kind: "resize"; id: string; fixed: Point }
  | { kind: "label"; id: string; field: FixtureField }
  /** A position's name is dragged. `far` is the name at the end of its path. */
  | { kind: "name"; id: string; far: boolean }
  | { kind: "box"; start: Point; current: Point; adding: boolean }
  | { kind: "draw"; start: Point; current: Point };

export function Canvas({
  plan,
  layout,
  tool,
  typeId,
  layerId,
  gridMm,
  selection,
  onSelect,
  onChange,
  onNote,
  onMeasure,
  onEditNote,
  readOnly,
  faults,
  images,
  sheetNumber,
  fitKey,
  revealKey,
  zoomRef,
}: CanvasProps) {
  const holder = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ cx: 0, cy: 0, k: 0.05 });
  const [preview, setPreview] = useState<PlanDocument | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** The position a fixture being dragged or placed will hang on, and where on it. */
  const [catching, setCatching] = useState<{ id: string; at: Point } | null>(
    null,
  );
  /** The view a gesture has reached, shown by moving the drawn SVG until it's drawn again. */
  const live = useRef<View | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touches = useRef(new Map<number, Point>());

  const shown = preview ?? plan;
  // Fixtures hung too close together, checked on the plan as it's being dragged so the mark
  // comes and goes under the pointer. Only real sizes mean anything, so not in the schematic.
  const spacing = useMemo(
    () => (layout === "scaled" && !readOnly ? checkSpacing(shown) : []),
    [shown, layout, readOnly],
  );
  const chosen = useMemo(() => new Set(selection), [selection]);

  useEffect(() => {
    const element = holder.current!;
    const observer = new ResizeObserver(() =>
      setSize({ w: element.clientWidth, h: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Fit the sheet, or whatever is drawn beyond it, when a plan opens or its layout changes.
  useEffect(() => {
    if (!size.w || !size.h) return;
    const { centre, widthMm, heightMm } = sheet(plan, layout);
    const box = boxOf([
      { x: centre.x - widthMm / 2, y: centre.y - heightMm / 2 },
      { x: centre.x + widthMm / 2, y: centre.y + heightMm / 2 },
      ...planPoints(plan, layout),
    ])!;
    setView({
      cx: (box.x0 + box.x1) / 2,
      cy: (box.y0 + box.y1) / 2,
      k:
        Math.min(
          size.w / (box.x1 - box.x0 || 1),
          size.h / (box.y1 - box.y0 || 1),
        ) * 0.94,
    });
    // Only when asked to fit, or the canvas first gets a size: not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, layout, size.w > 0 && size.h > 0]);

  useEffect(() => {
    if (!revealKey || !size.w) return;
    const box = boxOf(selection.flatMap((id) => itemPoints(plan, id, layout)));
    if (!box) return;
    setView((v) => {
      const halfW = size.w / v.k / 2;
      const halfH = size.h / v.k / 2;
      const inSight =
        box.x0 >= v.cx - halfW &&
        box.x1 <= v.cx + halfW &&
        box.y0 >= v.cy - halfH &&
        box.y1 <= v.cy + halfH;
      return inSight
        ? v
        : { ...v, cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2 };
    });
    // Only when asked to, not whenever the selection or the plan changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealKey]);

  // --- The view ---

  const showLive = useCallback(
    (next: View) => {
      live.current = next;
      const r = next.k / view.k;
      const tx = (size.w / 2) * (1 - r) + (view.cx - next.cx) * next.k;
      const ty = (size.h / 2) * (1 - r) + (next.cy - view.cy) * next.k;
      svg.current!.style.transform = `translate(${tx}px, ${ty}px) scale(${r})`;
    },
    [view, size],
  );
  const commitView = useCallback(() => {
    clearTimeout(settle.current);
    if (live.current) setView(live.current);
  }, []);
  // The stretched picture is let go in the same frame as the sharp one is drawn.
  useLayoutEffect(() => {
    live.current = null;
    if (svg.current) svg.current.style.transform = "";
  }, [view]);

  const current = () => live.current ?? view;
  const local = (e: { clientX: number; clientY: number }): Point => {
    const rect = holder.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const toPlan = (screen: Point, v = current()): Point => ({
    x: v.cx + (screen.x - size.w / 2) / v.k,
    y: v.cy - (screen.y - size.h / 2) / v.k,
  });
  /** A view at zoom `k` that keeps the same point of the plan under a point of the screen. */
  const zoomedAbout = (v: View, screen: Point, k: number): View => {
    const clamped = Math.min(MAX_K, Math.max(MIN_K, k));
    const under = toPlan(screen, v);
    return {
      k: clamped,
      cx: under.x - (screen.x - size.w / 2) / clamped,
      cy: under.y + (screen.y - size.h / 2) / clamped,
    };
  };

  useEffect(() => {
    if (!zoomRef) return;
    zoomRef.current = (factor) =>
      setView((v) =>
        zoomedAbout(v, { x: size.w / 2, y: size.h / 2 }, v.k * factor),
      );
  });

  // The wheel pans, and zooms with Ctrl or Cmd held, which is also what a pinch on a trackpad
  // sends. It has to be listened for directly to be allowed to stop the page scrolling.
  useEffect(() => {
    const element = holder.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = current();
      const next =
        e.ctrlKey || e.metaKey
          ? zoomedAbout(v, local(e), v.k * Math.exp(-e.deltaY * 0.01))
          : {
              ...v,
              cx: v.cx + (e.shiftKey ? e.deltaY : e.deltaX) / v.k,
              cy: v.cy - (e.shiftKey ? 0 : e.deltaY) / v.k,
            };
      showLive(next);
      clearTimeout(settle.current);
      settle.current = setTimeout(commitView, 140);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  });

  // A field being typed in is finished before the plan hears about a press on it. Otherwise the
  // press would change what's selected first, and the text would go to the newly selected thing.
  useEffect(() => {
    const element = holder.current!;
    const finishTyping = () => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body)
        flushSync(() => active.blur());
    };
    element.addEventListener("pointerdown", finishTyping, { capture: true });
    return () =>
      element.removeEventListener("pointerdown", finishTyping, {
        capture: true,
      });
  }, []);

  // --- Editing ---

  const editable = useMemo(() => editableIds(plan), [plan]);
  const snap = (p: Point, e: { altKey: boolean }): Point =>
    e.altKey || !gridMm
      ? p
      : { x: snapTo(p.x, gridMm), y: snapTo(p.y, gridMm) };
  /** With Shift held, a line from `from` keeps to the nearer of across and up. */
  const straight = (from: Point, to: Point, e: { shiftKey: boolean }): Point =>
    !e.shiftKey
      ? to
      : Math.abs(to.x - from.x) > Math.abs(to.y - from.y)
        ? { x: to.x, y: from.y }
        : { x: from.x, y: to.y };

  const idAt = (target: EventTarget | null) =>
    (target as Element | null)?.closest?.("[data-id]")?.getAttribute("data-id");

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, local(e));
      if (touches.current.size === 2) {
        // A second finger turns whatever was going on into a pinch.
        setPreview(null);
        commitView();
        const [a, b] = [...touches.current.values()];
        setDrag({
          kind: "pinch",
          view: current(),
          gap: distance(a, b),
          mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        });
        return;
      }
    }
    holder.current!.setPointerCapture(e.pointerId);
    const screen = local(e);
    const at = toPlan(screen);
    const pan = () =>
      setDrag({
        kind: "pan",
        pointer: e.pointerId,
        from: screen,
        view: current(),
      });
    if (e.button === 1 || tool === "pan") return pan();
    if (e.button !== 0) return;

    const handle = (e.target as Element).closest?.("[data-handle]");
    if (handle && !readOnly) {
      const id = handle.getAttribute("data-for")!;
      if (handle.getAttribute("data-handle") === "rotate") {
        const fixture = plan.fixtures.find((f) => f.id === id)!;
        const drawn = fixturePlace(fixture, layout, positionsById(plan));
        setDrag({
          kind: "rotate",
          id,
          centre: drawn.at,
          from: drawn.rotation,
        });
      } else if (handle.getAttribute("data-handle") === "label") {
        setDrag({
          kind: "label",
          id,
          field: handle.getAttribute("data-field") as FixtureField,
        });
      } else if (handle.getAttribute("data-handle") === "name") {
        setDrag({
          kind: "name",
          id,
          far: handle.getAttribute("data-far") === "true",
        });
      } else if (handle.getAttribute("data-handle") === "resize") {
        const corners = shapePoints(plan.shapes.find((sh) => sh.id === id)!);
        const index = Number(handle.getAttribute("data-index"));
        setDrag({ kind: "resize", id, fixed: corners[(index + 2) % 4] });
      } else
        setDrag({
          kind: "point",
          id,
          index: Number(handle.getAttribute("data-index")),
        });
      return;
    }

    if (tool === "select") {
      const hit = idAt(e.target);
      if (hit && (editable.has(hit) || readOnly)) {
        const group = withGroups(plan, [hit]);
        let ids = selection;
        let toggle: string | null = null;
        if (e.shiftKey) {
          if (chosen.has(hit)) toggle = hit;
          else ids = [...selection, ...group];
        } else if (!chosen.has(hit)) ids = group;
        if (ids !== selection) onSelect(ids);
        if (readOnly) return;
        const fixture = plan.fixtures.find((f) => f.id === hit);
        setDrag({
          kind: "move",
          ids,
          start: at,
          fixtureAt: fixture
            ? fixturePlace(fixture, layout, positionsById(plan)).at
            : null,
          moved: false,
          toggle,
        });
        return;
      }
      // A finger on nothing moves the view. A mouse or pen draws a box to select with.
      if (e.pointerType === "touch") return pan();
      setDrag({ kind: "box", start: at, current: at, adding: e.shiftKey });
      return;
    }
    if (readOnly && tool !== "measure") return pan();

    if (tool === "fixture") {
      if (!typeId) return;
      const hung = nearestPosition(plan, at, layout, SNAP_PX / current().k);
      const point = hung && !e.altKey ? hung.on.point : snap(at, e);
      const id = uid();
      const fixture = fixtureSchema.parse({
        id,
        layerId,
        typeId,
        positionId: hung && !e.altKey ? hung.position.id : null,
        at: point,
        // Placed by hand in the schematic layout: that's its place there, and its real place
        // starts the same until it's moved in the scaled one.
        schematic: layout === "schematic" ? { at: point, rotation: 0 } : null,
      });
      onChange(
        { ...plan, fixtures: [...plan.fixtures, fixture] },
        "Add fixture",
      );
      onSelect([id]);
      return;
    }
    if (tool === "note") return onNote(snap(at, e));
    const start = snap(at, e);
    setDrag({ kind: "draw", start, current: start });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId))
      touches.current.set(e.pointerId, local(e));
    if (!drag) {
      // With the fixture tool, show which position a click here would hang the fixture on.
      const hung =
        tool === "fixture" && !readOnly && !e.altKey
          ? nearestPosition(plan, toPlan(local(e)), layout, SNAP_PX / view.k)
          : null;
      if (hung || catching)
        setCatching(hung && { id: hung.position.id, at: hung.on.point });
      return;
    }
    const screen = local(e);
    const at = toPlan(screen);
    switch (drag.kind) {
      case "pinch": {
        const [a, b] = [...touches.current.values()];
        if (!a || !b) return;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const zoomed = zoomedAbout(
          drag.view,
          drag.mid,
          (drag.view.k * distance(a, b)) / (drag.gap || 1),
        );
        showLive({
          ...zoomed,
          cx: zoomed.cx - (mid.x - drag.mid.x) / zoomed.k,
          cy: zoomed.cy + (mid.y - drag.mid.y) / zoomed.k,
        });
        return;
      }
      case "pan":
        if (e.pointerId !== drag.pointer) return;
        showLive({
          ...drag.view,
          cx: drag.view.cx - (screen.x - drag.from.x) / drag.view.k,
          cy: drag.view.cy + (screen.y - drag.from.y) / drag.view.k,
        });
        return;
      case "move": {
        let delta = sub(at, drag.start);
        if (!drag.moved && Math.hypot(delta.x, delta.y) * view.k < 4) return;
        delta = sub(straight(drag.start, at, e), drag.start);
        const moving = new Set(drag.ids);
        const others = new Set(
          plan.positions.filter((p) => !moving.has(p.id)).map((p) => p.id),
        );
        const hung =
          drag.fixtureAt && !e.altKey
            ? nearestPosition(
                plan,
                add(drag.fixtureAt, delta),
                layout,
                SNAP_PX / view.k,
                others,
              )
            : null;
        if (hung && drag.fixtureAt) delta = sub(hung.on.point, drag.fixtureAt);
        else delta = snap(delta, e);
        setCatching(hung && { id: hung.position.id, at: hung.on.point });
        drag.moved = true;
        setPreview(moveItems(plan, drag.ids, delta, layout, ON_POSITION_MM));
        return;
      }
      case "rotate": {
        // A fixture's front is towards +y, a quarter turn on from the angle to the pointer.
        let rotation = angleOf(drag.centre, at) - 90;
        if (!e.altKey) rotation = snapTo(rotation, 15);
        setPreview(rotateItems(plan, [drag.id], rotation - drag.from, layout));
        return;
      }
      case "point":
        setPreview(
          movePoint(
            plan,
            drag.id,
            drag.index,
            snap(at, e),
            layout,
            e.altKey ? 0 : SNAP_PX / view.k,
          ),
        );
        return;
      case "resize":
        setPreview(resizeShape(plan, drag.id, drag.fixed, snap(at, e)));
        return;
      case "label": {
        const moved = plan.fixtures.find((f) => f.id === drag.id)!;
        const place = fixturePlace(moved, layout, positionsById(plan));
        const offset = rotate(sub(at, place.at), -place.rotation);
        setPreview({
          ...plan,
          fixtures: plan.fixtures.map((f) =>
            f === moved
              ? {
                  ...f,
                  labelOffsets: { ...f.labelOffsets, [drag.field]: offset },
                }
              : f,
          ),
        });
        return;
      }
      case "name": {
        const named = plan.positions.find((p) => p.id === drag.id)!;
        const path = positionPath(named, layout);
        const tip = drag.far ? path[path.length - 1] : path[0];
        const by = sub(at, tip);
        setPreview({
          ...plan,
          positions: plan.positions.map((p) =>
            p === named
              ? { ...p, nameOffset: { x: drag.far ? -by.x : by.x, y: by.y } }
              : p,
          ),
        });
        return;
      }
      case "box":
        setDrag({ ...drag, current: at });
        return;
      case "draw":
        setDrag({
          ...drag,
          current: straight(drag.start, snap(at, e), e),
        });
        return;
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    const ended = drag;
    if (!ended) return;
    setCatching(null);
    if (ended.kind === "pinch" && touches.current.size > 0) {
      // One finger is still down: carry on as a pan from where the pinch got to.
      commitView();
      const [pointer, from] = [...touches.current.entries()][0];
      setDrag({ kind: "pan", pointer, from, view: current() });
      return;
    }
    setDrag(null);
    switch (ended.kind) {
      case "pan":
      case "pinch":
        commitView();
        return;
      case "move":
        if (preview) onChange(preview, "Move");
        else if (ended.toggle)
          onSelect(selection.filter((id) => id !== ended.toggle));
        break;
      case "rotate":
        if (preview) onChange(preview, "Rotate");
        break;
      case "point":
      case "resize":
        if (preview) onChange(preview, "Reshape");
        break;
      case "name":
        if (preview) onChange(preview, "Move name");
        break;
      case "label":
        if (preview) onChange(preview, "Move label");
        break;
      case "box": {
        const box = boxFrom(ended.start, ended.current);
        const small = distance(ended.start, ended.current) * view.k < 4;
        const found = small ? [] : idsInBox(plan, layout, box, editable);
        onSelect(
          withGroups(
            plan,
            ended.adding ? [...new Set([...selection, ...found])] : found,
          ),
        );
        break;
      }
      case "draw": {
        if (tool === "measure") {
          if (distance(ended.start, ended.current) > 0)
            onMeasure?.(ended.start, ended.current);
          break;
        }
        const made = drawn(
          plan,
          tool,
          ended.start,
          ended.current,
          layerId,
          layout,
          SNAP_PX / view.k,
        );
        if (made) {
          onChange(made.plan, made.label);
          onSelect([made.id]);
        }
        break;
      }
    }
    setPreview(null);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const hit = idAt(e.target);
    if (hit && !readOnly && plan.notes.some((note) => note.id === hit))
      onEditNote(hit);
  };

  // --- What's drawn over the plan ---

  const paper = sheet(shown, layout);
  // Things on screen that stay the same size whatever the zoom.
  const px = (n: number) => n / view.k;
  const single = selection.length === 1 ? selection[0] : null;
  const namedPosition = single
    ? shown.positions.find((p) => p.id === single)
    : undefined;
  const fixture = single && shown.fixtures.find((f) => f.id === single);
  const position = single && shown.positions.find((p) => p.id === single);
  const line =
    single &&
    shown.shapes.find((s) => s.id === single && s.kind === "polyline");
  const sized =
    single &&
    shown.shapes.find(
      (s) =>
        s.id === single && (s.kind === "rectangle" || s.kind === "ellipse"),
    );
  const measured =
    single &&
    shown.shapes.find((s) => s.id === single && s.kind === "dimension");
  const measuredEnds =
    measured && measured.kind === "dimension"
      ? dimensionEnds(shown, measured, layout)
      : null;
  const handlePoints =
    (position && positionPath(position, layout)) ||
    (line && line.kind === "polyline" && line.points) ||
    (measuredEnds && [measuredEnds.from, measuredEnds.to]) ||
    [];
  const fixtureDrawn =
    fixture && fixturePlace(fixture, layout, positionsById(shown));
  const drawing = drag?.kind === "draw" ? drag : null;
  const gridShown = gridMm > 0 && gridMm * view.k >= 6;
  const span = { w: size.w / view.k, h: size.h / view.k };

  return (
    <div
      ref={holder}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        touchAction: "none",
        userSelect: "none",
        background: "#e9ecef",
        cursor:
          tool === "pan" || drag?.kind === "pan"
            ? "grab"
            : tool === "select"
              ? "default"
              : "crosshair",
      }}
    >
      <svg
        ref={svg}
        width={size.w}
        height={size.h}
        style={{ display: "block", transformOrigin: "0 0" }}
      >
        <defs>
          <pattern
            id={`${PREFIX}grid`}
            width={gridMm || 1}
            height={gridMm || 1}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M${gridMm || 1} 0 H0 V${gridMm || 1}`}
              fill="none"
              stroke="#dee2e6"
              strokeWidth={px(1)}
            />
          </pattern>
        </defs>
        <g
          transform={`translate(${size.w / 2} ${size.h / 2}) scale(${view.k} ${-view.k}) translate(${-view.cx} ${-view.cy})`}
        >
          <rect
            x={paper.centre.x - paper.widthMm / 2}
            y={paper.centre.y - paper.heightMm / 2}
            width={paper.widthMm}
            height={paper.heightMm}
            fill="#ffffff"
            stroke="#ced4da"
            strokeWidth={px(1)}
          />
          {gridShown && (
            <rect
              x={view.cx - span.w}
              y={view.cy - span.h}
              width={span.w * 2}
              height={span.h * 2}
              fill={`url(#${PREFIX}grid)`}
              pointerEvents="none"
            />
          )}
          {/* The centre line and the setting line, which everything is measured from. */}
          <path
            d={`M0 ${view.cy - span.h} V${view.cy + span.h} M${view.cx - span.w} 0 H${view.cx + span.w}`}
            fill="none"
            stroke="#fa5252"
            strokeOpacity={0.5}
            strokeWidth={px(1)}
            strokeDasharray={`${px(12)} ${px(4)} ${px(2)} ${px(4)}`}
            pointerEvents="none"
          />
          <PlanDrawing
            plan={shown}
            layout={layout}
            idPrefix={PREFIX}
            selection={chosen}
            images={images}
            hitMm={px(12)}
          />
          {faults && (
            <FaultBadges
              plan={shown}
              layout={layout}
              faults={faults}
              sizeMm={px(16)}
            />
          )}
          <g pointerEvents="none">
            <Sheet
              plan={shown}
              layout={layout}
              symbolPrefix={`${PREFIX}symbol-`}
              images={images}
              number={sheetNumber}
            />
          </g>

          {/* Fixtures on no position, marked so they're easy to find. */}
          {!readOnly &&
            shown.fixtures
              .filter((f) => f.positionId === null && editable.has(f.id))
              .map((f) => {
                const place = fixturePlace(f, layout, positionsById(shown));
                return (
                  <circle
                    key={f.id}
                    {...cxy(place.at)}
                    r={px(4)}
                    fill="#fd7e14"
                    stroke="#ffffff"
                    strokeWidth={px(1)}
                    pointerEvents="none"
                  />
                );
              })}
          {/* Fixtures too close to a neighbour. Drawn here and not on the plan, so never printed. */}
          {[...new Set(spacing.flatMap((issue) => issue.fixtureIds))].map(
            (id) => {
              const crowded = shown.fixtures.find((f) => f.id === id);
              if (!crowded) return null;
              const place = fixturePlace(crowded, layout, positionsById(shown));
              const issue =
                id === single && spacing.find((i) => i.fixtureIds.includes(id));
              const words = issue
                ? issue.kind === "FIXTURES_OVERLAP"
                  ? "Overlaps the next fixture"
                  : "Too close to the next fixture"
                : "";
              return (
                <g key={id} pointerEvents="none" data-crowded={id}>
                  <circle
                    {...cxy(place.at)}
                    r={px(13)}
                    fill="none"
                    stroke="#f59f00"
                    strokeWidth={px(2)}
                    strokeDasharray={`${px(4)} ${px(3)}`}
                  />
                  {words && (
                    <g
                      transform={`translate(${place.at.x} ${place.at.y}) scale(1 -1)`}
                    >
                      <rect
                        x={px(16)}
                        y={px(14)}
                        width={px(words.length * 6.6 + 14)}
                        height={px(20)}
                        rx={px(4)}
                        fill="#f59f00"
                      />
                      <text
                        x={px(23)}
                        y={px(28)}
                        fontSize={px(12)}
                        fontFamily={FONT}
                        fill="#000000"
                      >
                        {words}
                      </text>
                    </g>
                  )}
                </g>
              );
            },
          )}
          {/* The position a fixture hangs on, or is about to. */}
          {[catching?.id, !catching && fixture ? fixture.positionId : null].map(
            (id) => {
              const held = id && shown.positions.find((p) => p.id === id);
              if (!held) return null;
              const path = positionPath(held, layout);
              const label = catching?.at ?? path[0];
              return (
                <g key={held.id} pointerEvents="none">
                  {path.length > 1 ? (
                    <polyline
                      points={path.map((p) => `${p.x},${p.y}`).join(" ")}
                      fill="none"
                      stroke={SELECTED}
                      strokeOpacity={catching ? 0.45 : 0.25}
                      strokeWidth={Math.max(held.widthMm, 0) + px(10)}
                      strokeLinecap="round"
                    />
                  ) : (
                    <circle
                      {...cxy(path[0])}
                      r={px(16)}
                      fill={SELECTED}
                      fillOpacity={catching ? 0.45 : 0.25}
                    />
                  )}
                  {catching && (
                    <g
                      transform={`translate(${label.x} ${label.y}) scale(1 -1)`}
                    >
                      <rect
                        x={px(12)}
                        y={px(-34)}
                        width={px(held.name.length * 7 + 34)}
                        height={px(20)}
                        rx={px(4)}
                        fill={SELECTED}
                      />
                      <text
                        x={px(18)}
                        y={px(-20)}
                        fontSize={px(12)}
                        fontFamily={FONT}
                        fill="#ffffff"
                      >
                        {`On ${held.name}`}
                      </text>
                    </g>
                  )}
                </g>
              );
            },
          )}
          {!readOnly && fixtureDrawn && fixture && (
            <g>
              <line
                x1={fixtureDrawn.at.x}
                y1={fixtureDrawn.at.y}
                {...xy2(
                  add(
                    fixtureDrawn.at,
                    rotate({ x: 0, y: px(46) }, fixtureDrawn.rotation),
                  ),
                )}
                stroke={SELECTED}
                strokeWidth={px(1)}
                pointerEvents="none"
              />
              <circle
                data-handle="rotate"
                data-for={fixture.id}
                {...cxy(
                  add(
                    fixtureDrawn.at,
                    rotate({ x: 0, y: px(46) }, fixtureDrawn.rotation),
                  ),
                )}
                r={px(7)}
                fill="#ffffff"
                stroke={SELECTED}
                strokeWidth={px(2)}
                style={{ cursor: "grab" }}
              />
            </g>
          )}
          {!readOnly &&
            fixtureDrawn &&
            fixture &&
            shown.fixtureTypes
              .find((type) => type.id === fixture.typeId)
              ?.labels.filter(
                (slot) =>
                  labelText(fixture, slot.field) &&
                  !fixture.hiddenLabels.includes(slot.field),
              )
              .map((slot) => {
                const labelSize = slot.sizePaperMm * paper.scale;
                const at = add(
                  fixtureDrawn.at,
                  rotate(
                    drawnOffset(
                      shown.fixtureTypes.find(
                        (type) => type.id === fixture.typeId,
                      )!,
                      slot,
                      fixture.labelOffsets[slot.field],
                      textWidth(
                        labelText(fixture, slot.field),
                        labelSize,
                        slot.bold,
                      ),
                      labelSize,
                    ),
                    fixtureDrawn.rotation,
                  ),
                );
                const half = Math.max(
                  px(8),
                  slot.sizePaperMm * paper.scale * 0.9,
                );
                return (
                  <rect
                    key={slot.field}
                    data-handle="label"
                    data-for={fixture.id}
                    data-field={slot.field}
                    x={at.x - half}
                    y={at.y - half}
                    width={half * 2}
                    height={half * 2}
                    rx={px(3)}
                    fill="#ffffff"
                    fillOpacity={0}
                    stroke={SELECTED}
                    strokeWidth={px(1)}
                    strokeDasharray={`${px(3)} ${px(2)}`}
                    style={{ cursor: "move" }}
                  />
                );
              })}
          {/* A selected position's name, to drag clear of whatever it's written over. */}
          {!readOnly &&
            namedPosition &&
            positionNames(
              namedPosition,
              layout,
              shown.page.units,
              paper.scale,
            ).map((name, i) => {
              const [a, , c] = textCorners(name);
              return (
                <rect
                  key={i}
                  data-handle="name"
                  data-for={namedPosition.id}
                  data-far={
                    namedPosition.nameShown === "end" || i === 1
                      ? "true"
                      : "false"
                  }
                  x={a.x - px(3)}
                  y={a.y - px(3)}
                  width={c.x - a.x + px(6)}
                  height={c.y - a.y + px(6)}
                  rx={px(3)}
                  fill="#ffffff"
                  fillOpacity={0}
                  stroke={SELECTED}
                  strokeWidth={px(1)}
                  strokeDasharray={`${px(3)} ${px(2)}`}
                  style={{ cursor: "move" }}
                />
              );
            })}
          {!readOnly &&
            single &&
            handlePoints.length > 1 &&
            handlePoints.map((p, index) => (
              <rect
                key={index}
                data-handle="point"
                data-for={single}
                data-index={index}
                x={p.x - px(5)}
                y={p.y - px(5)}
                width={px(10)}
                height={px(10)}
                fill="#ffffff"
                stroke={SELECTED}
                strokeWidth={px(2)}
                style={{ cursor: "move" }}
              />
            ))}
          {!readOnly &&
            sized &&
            shapePoints(sized).map((p, index) => (
              <rect
                key={index}
                data-handle="resize"
                data-for={sized.id}
                data-index={index}
                x={p.x - px(5)}
                y={p.y - px(5)}
                width={px(10)}
                height={px(10)}
                fill="#ffffff"
                stroke={SELECTED}
                strokeWidth={px(2)}
                style={{ cursor: "nwse-resize" }}
              />
            ))}
          {drag?.kind === "box" && (
            <rect
              {...rectOf(boxFrom(drag.start, drag.current))}
              fill={SELECTED}
              fillOpacity={0.08}
              stroke={SELECTED}
              strokeWidth={px(1)}
              pointerEvents="none"
            />
          )}
          {drawing &&
            (tool === "ellipse" ? (
              <ellipse
                cx={(drawing.start.x + drawing.current.x) / 2}
                cy={(drawing.start.y + drawing.current.y) / 2}
                rx={Math.abs(drawing.current.x - drawing.start.x) / 2}
                ry={Math.abs(drawing.current.y - drawing.start.y) / 2}
                fill="none"
                stroke={SELECTED}
                strokeWidth={px(2)}
              />
            ) : tool === "rectangle" ? (
              <rect
                {...rectOf(boxFrom(drawing.start, drawing.current))}
                fill="none"
                stroke={SELECTED}
                strokeWidth={px(2)}
              />
            ) : (
              <line
                x1={drawing.start.x}
                y1={drawing.start.y}
                {...xy2(drawing.current)}
                stroke={SELECTED}
                strokeWidth={px(2)}
              />
            ))}
        </g>
      </svg>
    </div>
  );
}

const xy2 = (p: Point) => ({ x2: p.x, y2: p.y });
const cxy = (p: Point) => ({ cx: p.x, cy: p.y });
const rectOf = (box: Box) => ({
  x: box.x0,
  y: box.y0,
  width: box.x1 - box.x0,
  height: box.y1 - box.y0,
});

/** Moves one point of a position's line or of a drawn line. */
function movePoint(
  plan: PlanDocument,
  id: string,
  index: number,
  to: Point,
  layout: Layout,
  tolerance = 0,
): PlanDocument {
  const replace = (path: Point[]) => path.map((p, i) => (i === index ? to : p));
  const measured = plan.shapes.find(
    (shape) => shape.id === id && shape.kind === "dimension",
  );
  if (measured) {
    const anchor = anchorNear(plan, to, layout, tolerance, id);
    const end =
      index === 0
        ? { from: anchor?.at ?? to, fromRef: anchor?.ref ?? null }
        : { to: anchor?.at ?? to, toRef: anchor?.ref ?? null };
    return {
      ...plan,
      shapes: plan.shapes.map((shape) =>
        shape === measured ? { ...shape, ...end } : shape,
      ),
    };
  }
  return {
    ...plan,
    positions: plan.positions.map((position) => {
      if (position.id !== id) return position;
      return layout === "scaled"
        ? { ...position, path: replace(position.path) }
        : {
            ...position,
            schematic: { path: replace(positionPath(position, layout)) },
          };
    }),
    shapes: plan.shapes.map((shape) =>
      shape.id === id && shape.kind === "polyline"
        ? { ...shape, points: replace(shape.points) }
        : shape,
    ),
  };
}

/** Resizes a rectangle or ellipse so one corner stays at `fixed` and the opposite one is at `to`. */
function resizeShape(
  plan: PlanDocument,
  id: string,
  fixed: Point,
  to: Point,
): PlanDocument {
  return {
    ...plan,
    shapes: plan.shapes.map((shape) => {
      if (shape.id !== id) return shape;
      if (shape.kind !== "rectangle" && shape.kind !== "ellipse") return shape;
      // The size is measured in the shape's own frame, so a turned shape keeps its turn.
      const across = rotate(sub(to, fixed), -shape.rotation);
      const at = { x: (fixed.x + to.x) / 2, y: (fixed.y + to.y) / 2 };
      return shape.kind === "rectangle"
        ? {
            ...shape,
            at,
            widthMm: Math.abs(across.x),
            heightMm: Math.abs(across.y),
          }
        : {
            ...shape,
            at,
            radiusXMm: Math.abs(across.x) / 2,
            radiusYMm: Math.abs(across.y) / 2,
          };
    }),
  };
}

/** What a drawing tool makes from a drag between two points, or nothing if it didn't move. */
function drawn(
  plan: PlanDocument,
  tool: Tool,
  a: Point,
  b: Point,
  layerId: string,
  layout: Layout,
  tolerance: number,
): { plan: PlanDocument; id: string; label: string } | null {
  if (a.x === b.x && a.y === b.y) return null;
  const id = uid();
  if (tool === "dimension") {
    // An end dropped on something is fixed to it, and follows it from then on.
    const from = anchorNear(plan, a, layout, tolerance);
    const to = anchorNear(plan, b, layout, tolerance);
    return {
      id,
      label: "Add dimension",
      plan: {
        ...plan,
        shapes: [
          ...plan.shapes,
          shapeSchema.parse({
            id,
            layerId,
            kind: "dimension",
            from: from?.at ?? a,
            to: to?.at ?? b,
            fromRef: from?.ref ?? null,
            toRef: to?.ref ?? null,
            stroke: { widthPaperMm: 0.18 },
          }),
        ],
      },
    };
  }
  if (tool === "position")
    return {
      id,
      label: "Add position",
      plan: {
        ...plan,
        positions: [
          ...plan.positions,
          positionSchema.parse({
            id,
            layerId,
            name: nextPositionName(plan),
            kind: "bar",
            path: [a, b],
          }),
        ],
      },
    };
  const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const made =
    tool === "line"
      ? { kind: "polyline", points: [a, b] }
      : tool === "rectangle"
        ? {
            kind: "rectangle",
            at: centre,
            widthMm: Math.abs(b.x - a.x),
            heightMm: Math.abs(b.y - a.y),
          }
        : tool === "ellipse"
          ? {
              kind: "ellipse",
              at: centre,
              radiusXMm: Math.abs(b.x - a.x) / 2,
              radiusYMm: Math.abs(b.y - a.y) / 2,
            }
          : null;
  if (!made) return null;
  return {
    id,
    label: "Add shape",
    plan: {
      ...plan,
      shapes: [...plan.shapes, shapeSchema.parse({ id, layerId, ...made })],
    },
  };
}

/** The ids of everything that lies wholly inside a box. */
export function idsInBox(
  plan: PlanDocument,
  layout: Layout,
  box: Box,
  among: Set<string>,
): string[] {
  const positions = positionsById(plan);
  const inside = (pts: Point[]) =>
    pts.length > 0 && pts.every((p) => inBox(box, p));
  return [
    ...plan.positions
      .filter((p) => inside(positionPath(p, layout)))
      .map((p) => p.id),
    ...plan.fixtures
      .filter((f) => inside([fixturePlace(f, layout, positions).at]))
      .map((f) => f.id),
    ...plan.shapes
      .filter((s) => shownIn(s, layout) && inside(shapePoints(s)))
      .map((s) => s.id),
    ...plan.notes
      .filter((n) => shownIn(n, layout) && inside([n.at]))
      .map((n) => n.id),
  ].filter((id) => among.has(id));
}
