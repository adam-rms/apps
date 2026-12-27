// Draws fixture symbols, seen from above, from each fixture's real size.
//
// Every symbol here is our own drawing, worked out from a fixture's length and width and the
// long-standing drafting conventions for each family of lantern. Nothing is traced or imported.
//
// A symbol is in the plan document's frame (see ../model/schema.ts): millimetres at full size,
// the hanging point at the origin, x to the symbol's right and the front towards +y. It is two
// SVG path strings and nothing else: `path`, the outline, which the editor fills so a light
// hides the bar beneath it, and `detailPath`, lighter lines such as a lens or a shutter.
//
// The functions below are written looking down on a light that points up the page, with y
// growing down the page as SVG has it. `Path` turns that over as it writes, so what comes out
// has y growing towards the front.

/** What a symbol is drawn from. Lengths are millimetres. */
export interface SymbolSpec {
  family: SymbolFamily;
  /** Front to back. For a moving head, its head. For an accessory, how far it reaches forward. */
  length: number;
  /** Side to side. For a moving head, its head. */
  width: number;
  /** How far back from the front the hanging point is, from 0 to 1. Each family has its own default. */
  pivot?: number;
  /** A profile's lens tube, where it's wider than the body, as on a long-throw profile. */
  lensWidth?: number;
  /** A profile with a zoom lens. */
  zoom?: boolean;
  /** An LED version of a lantern. */
  led?: boolean;
  /** A PAR with a ribbed, die-cast body. */
  fins?: boolean;
  /** Cells in a batten, or lamps across a blinder. */
  cells?: number;
  /** What kind of moving head. */
  head?: "spot" | "profile" | "wash" | "beam" | "hybrid";
  baseWidth?: number;
  baseDepth?: number;
  /** Wavy lines on a haze or smoke machine: two for haze, one for smoke. */
  waves?: number;
  /** How wide a haze or smoke machine's outlet is, as a share of its width. */
  outlet?: number;
  /** PAR cans on a bar, and each can's size. */
  cans?: number;
  canWidth?: number;
  canLength?: number;
  /** A half top hat. */
  half?: boolean;
  /**
   * Which one of a family that draws several things: a mark for something fitted inside a light,
   * a kind of box, desk, screen or rack unit, or a small item's icon.
   */
  kind?:
    | "iris"
    | "gobo"
    | "rotator"
    | "donut"
    | "wheel"
    | "case"
    | "rack"
    | "trolley"
    | "sub"
    | "receiver"
    | "handheld"
    | "headset"
    | "bodypack"
    | "pouch"
    | "battery"
    | "charger"
    | "antenna"
    | "strap"
    | "adapter"
    | "clamp"
    | "railClamp"
    | "tubeAdapter"
    | "holder"
    | "legClamp";
}

/** A drawn symbol. */
export interface Drawn {
  path: string;
  detailPath: string;
  /** The box the symbol fills. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** Where a channel number fits inside the outline, and the radius of clear space round it. */
  label: { x: number; y: number; clearRadius: number };
}

const n = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return r === 0 ? "0" : String(r);
};
const r1 = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return r === 0 ? 0 : r;
};

class Path {
  d: string[] = [];
  pts: [number, number][] = [];
  pt(x: number, y: number) {
    this.pts.push([x, -y]);
    return this;
  }
  M(x: number, y: number) {
    this.d.push(`M${n(x)} ${n(-y)}`);
    return this.pt(x, y);
  }
  L(x: number, y: number) {
    this.d.push(`L${n(x)} ${n(-y)}`);
    return this.pt(x, y);
  }
  /** An arc to (x, y). Where it bulges past its ends, the caller adds a point with `pt`. */
  A(rx: number, ry: number, x: number, y: number, sweep = 1) {
    this.d.push(`A${n(rx)} ${n(ry)} 0 0 ${1 - sweep} ${n(x)} ${n(-y)}`);
    return this.pt(x, y);
  }
  Z() {
    this.d.push("Z");
    return this;
  }
  poly(points: number[][], close = true) {
    points.forEach(([x, y], i) => (i ? this.L(x, y) : this.M(x, y)));
    return close ? this.Z() : this;
  }
  line(x0: number, y0: number, x1: number, y1: number) {
    return this.M(x0, y0).L(x1, y1);
  }
  circle(cx: number, cy: number, r: number) {
    this.M(cx - r, cy)
      .A(r, r, cx + r, cy)
      .A(r, r, cx - r, cy)
      .Z();
    return this.pt(cx, cy - r).pt(cx, cy + r);
  }
  rect(x0: number, y0: number, x1: number, y1: number, r = 0) {
    r = Math.min(r, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2);
    if (r < 0.5)
      return this.poly([
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ]);
    return this.M(x0 + r, y0)
      .L(x1 - r, y0)
      .A(r, r, x1, y0 + r)
      .L(x1, y1 - r)
      .A(r, r, x1 - r, y1)
      .L(x0 + r, y1)
      .A(r, r, x0, y1 - r)
      .L(x0, y0 + r)
      .A(r, r, x0 + r, y0)
      .Z();
  }
  /** A shallow arc between two points level with each other. A negative bulge is towards the front. */
  bow(x0: number, x1: number, y: number, bulge: number) {
    const half = Math.abs(x1 - x0) / 2;
    const b = Math.abs(bulge);
    const r = (half * half + b * b) / (2 * b);
    this.M(x0, y).A(r, r, x1, y, bulge < 0 ? 1 : 0);
    return this.pt((x0 + x1) / 2, y + bulge);
  }
}

function finish(
  body: Path,
  detail: Path,
  label: { x: number; y: number; r: number },
): Drawn {
  const pts = [...body.pts, ...detail.pts];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return {
    path: body.d.join(""),
    detailPath: detail.d.join(""),
    bounds: {
      minX: r1(Math.min(...xs)),
      minY: r1(Math.min(...ys)),
      maxX: r1(Math.max(...xs)),
      maxY: r1(Math.max(...ys)),
    },
    label: { x: r1(label.x), y: r1(-label.y), clearRadius: r1(label.r) },
  };
}

// ---------------------------------------------------------------- lanterns

// Profile spot. A lens tube at the front, a gate with shutters, and a lamp house behind.
// zoom: two lens lines and a knob on each side. lensWidth wider than the body gives a long-throw tube.
function profile({
  length: L,
  width: W,
  lensWidth,
  zoom = false,
  led = false,
  pivot = 0.52,
}: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  // The shutter tabs each side are part of the width.
  const t = W * 0.07;
  const h = W / 2 - t;
  const b = (lensWidth ?? W * 0.64) / 2;
  const yG = yF + L * 0.56;
  const body = new Path();
  const cham = L * 0.14;
  if (b <= h) {
    const s = Math.min(h - b, L * 0.08);
    body.poly([
      [-b, yF],
      [b, yF],
      [b, yG - s],
      [h, yG],
      [h, yR - cham],
      [h * 0.5, yR],
      [-h * 0.5, yR],
      [-h, yR - cham],
      [-h, yG],
      [-b, yG - s],
    ]);
  } else {
    // Long-throw: a wide front tube necks down to the body.
    const yT = yF + L * 0.34;
    const yN = yF + L * 0.46;
    body.poly([
      [-b, yF],
      [b, yF],
      [b, yT],
      [h * 0.8, yN],
      [h * 0.8, yG],
      [h, yG],
      [h, yR - cham],
      [h * 0.5, yR],
      [-h * 0.5, yR],
      [-h, yR - cham],
      [-h, yG],
      [-h * 0.8, yG],
      [-h * 0.8, yN],
      [-b, yT],
    ]);
  }
  const det = new Path();
  // Gate, with a shutter tab each side.
  det.line(-h, yG, h, yG);
  det.line(h, yG + L * 0.05, h + t, yG + L * 0.05);
  det.line(-h, yG + L * 0.05, -h - t, yG + L * 0.05);
  const lw = b;
  det.line(-lw, yF + L * 0.1, lw, yF + L * 0.1);
  if (zoom) {
    det.line(-lw, yF + L * 0.27, lw, yF + L * 0.27);
    det.line(lw, yF + L * 0.185, lw + t, yF + L * 0.185);
    det.line(-lw, yF + L * 0.185, -lw - t, yF + L * 0.185);
  }
  if (led) {
    // Cooling fins across the back of an LED engine.
    for (const f of [0.3, 0.5, 0.7]) {
      const y = yR - cham * f - L * 0.02;
      const x = h * (0.5 + 0.5 * f) * 0.8;
      det.line(-x, y, x, y);
    }
  }
  const ly = (yG + yR - cham) / 2 + L * 0.02;
  return finish(body, det, {
    x: 0,
    y: ly,
    r: Math.min(h, (yR - cham - yG) / 2) * 0.9,
  });
}

// The shared body of a fresnel or PC: a square front flange and a round-backed housing.
function lensBox({ length: L, width: W, pivot = 0.5 }: SymbolSpec) {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const hb = W * 0.44;
  const fl = L * 0.1;
  const r = Math.min(hb * 0.5, L * 0.3);
  const body = new Path()
    .M(-h, yF)
    .L(h, yF)
    .L(h, yF + fl)
    .L(hb, yF + fl)
    .L(hb, yR - r)
    .A(r, r, hb - r, yR)
    .L(-hb + r, yR)
    .A(r, r, -hb, yR - r)
    .L(-hb, yF + fl)
    .L(-h, yF + fl)
    .Z();
  return { body, yF, yR, h, hb, fl };
}

// Fresnel: stepped-lens rings shown as two arcs behind the front.
function fresnel(p: SymbolSpec): Drawn {
  const { length: L, led = false } = p;
  const { body, yF, yR, hb, fl } = lensBox(p);
  const det = new Path();
  const y = yF + fl;
  det.bow(-hb * 0.8, hb * 0.8, y, L * 0.16);
  det.bow(-hb * 0.45, hb * 0.45, y, L * 0.09);
  if (led) det.line(-hb * 0.6, yR - L * 0.12, hb * 0.6, yR - L * 0.12);
  const top = y + L * 0.16;
  return finish(body, det, {
    x: 0,
    y: (top + yR) / 2,
    r: Math.min(hb, (yR - top) / 2) * 0.9,
  });
}

// PC: one convex lens bulging out of the front.
function pc(p: SymbolSpec): Drawn {
  const { length: L } = p;
  const { body, yF, yR, hb, fl } = lensBox(p);
  const det = new Path();
  det.bow(-hb * 0.7, hb * 0.7, yF, -L * 0.1);
  det.line(-hb, yF + fl * 2, hb, yF + fl * 2);
  const top = yF + fl * 2;
  return finish(body, det, {
    x: 0,
    y: (top + yR) / 2,
    r: Math.min(hb, (yR - top) / 2) * 0.9,
  });
}

// PAR can: a tube with a rounded back. fins: a die-cast body with cooling ribs.
function par({
  length: L,
  width: W,
  fins = false,
  pivot = 0.45,
}: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const cap = Math.min(L * 0.32, h * 1.2);
  const body = new Path()
    .M(-h, yF)
    .L(h, yF)
    .L(h, yR - cap)
    .A(h, cap, -h, yR - cap)
    .Z()
    .pt(0, yR);
  const det = new Path();
  det.line(-h, yF + L * 0.08, h, yF + L * 0.08);
  if (fins) {
    for (const f of [0.25, 0.5, 0.75]) {
      const y = yR - cap * f;
      const x = h * Math.sqrt(1 - (1 - f) * (1 - f)) * 0.75;
      det.line(-x, y, x, y);
    }
  }
  const top = yF + L * 0.08;
  const bottom = fins ? yR - cap : yR - cap * 0.4;
  return finish(body, det, {
    x: 0,
    y: (top + bottom) / 2,
    r: Math.min(h, (bottom - top) / 2) * 0.9,
  });
}

// LED PAR: a short round-cornered body with a double line at the front.
function ledPar({ length: L, width: W, pivot = 0.5 }: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const body = new Path().rect(-h, yF, h, yR, Math.min(h, L) * 0.22);
  const det = new Path();
  const g = Math.max(L * 0.1, 8);
  det.line(-h, yF + g, h, yF + g);
  det.line(-h * 0.7, yF + g * 2, h * 0.7, yF + g * 2);
  const top = yF + g * 2;
  return finish(body, det, {
    x: 0,
    y: (top + yR) / 2,
    r: Math.min(h, (yR - top) / 2) * 0.9,
  });
}

// Flood: wide at the front, narrow at the back, with a linear lamp.
function flood({ length: L, width: W, pivot = 0.5 }: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const body = new Path().poly([
    [-h, yF],
    [h, yF],
    [h, yF + L * 0.2],
    [h * 0.55, yR],
    [-h * 0.55, yR],
    [-h, yF + L * 0.2],
  ]);
  const det = new Path().line(
    -h * 0.55,
    yF + L * 0.45,
    h * 0.55,
    yF + L * 0.45,
  );
  return finish(body, det, {
    x: 0,
    y: yF + L * 0.72,
    r: Math.min(h * 0.55, L * 0.24),
  });
}

// Cyc flood: an asymmetric reflector, shown by a stepped body and a slanted line.
function cyc({
  length: L,
  width: W,
  led = false,
  pivot = 0.5,
}: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const yS = yF + L * 0.42;
  const body = new Path().poly([
    [-h, yF],
    [h, yF],
    [h, yS],
    [h * 0.6, yS],
    [h * 0.6, yR],
    [-h * 0.6, yR],
    [-h * 0.6, yS],
    [-h, yS],
  ]);
  const det = new Path().line(-h, yS, h, yF);
  if (led) det.line(-h, yF + L * 0.1, h * 0.52, yF + L * 0.1);
  return finish(body, det, {
    x: 0,
    y: (yS + yR) / 2,
    r: Math.min(h * 0.6, (yR - yS) / 2) * 0.9,
  });
}

// Batten or strip: a long box across the beam, divided into cells.
function batten({
  length: L,
  width: W,
  cells = 1,
  led = false,
  pivot = 0.5,
}: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const body = new Path().rect(-h, yF, h, yR, Math.min(L * 0.12, 12));
  const det = new Path();
  const g = L * 0.18;
  det.line(-h, yF + g, h, yF + g);
  if (led) det.line(-h * 0.94, yF + g * 1.8, h * 0.94, yF + g * 1.8);
  for (let i = 1; i < cells; i++) {
    const x = -h + (W * i) / cells;
    det.line(x, yF, x, led ? yF + g : yR);
  }
  const top = yF + g * (led ? 1.8 : 1);
  const cw = W / (led ? 1 : cells);
  const lx = led || cells % 2 ? 0 : -cw / 2;
  return finish(body, det, {
    x: lx,
    y: (top + yR) / 2,
    r: Math.min(cw / 2, (yR - top) / 2) * 0.9,
  });
}

// Blinder: lamps in a row, each bulging from the front.
function blinder({
  length: L,
  width: W,
  cells = 2,
  pivot = 0.5,
}: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const body = new Path().rect(-h, yF, h, yR, 6);
  const det = new Path();
  const cw = W / cells;
  for (let i = 0; i < cells; i++) {
    const x0 = -h + cw * i;
    det.bow(x0 + cw * 0.12, x0 + cw * 0.88, yF, -Math.min(cw * 0.3, L * 0.3));
    if (i) det.line(x0, yF, x0, yR);
  }
  const lx = cells % 2 ? 0 : -cw / 2;
  return finish(body, det, {
    x: lx,
    y: (yF + yR) / 2,
    r: Math.min(cw / 2, L / 2) * 0.85,
  });
}

// Strobe: a wide box with a zigzag.
function strobe({ length: L, width: W, pivot = 0.5 }: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const body = new Path().rect(-h, yF, h, yR, 6);
  const det = new Path();
  const steps = 6;
  const y0 = yF + L * 0.12;
  const y1 = yF + L * 0.34;
  det.M(-h * 0.85, y0);
  for (let i = 1; i <= steps; i++)
    det.L(-h * 0.85 + (h * 1.7 * i) / steps, i % 2 ? y1 : y0);
  return finish(body, det, {
    x: 0,
    y: (y1 + yR) / 2,
    r: Math.min(h, (yR - y1) / 2) * 0.9,
  });
}

// ------------------------------------------------------------ moving lights

// Followspot: a long tube with a handle at the back and its stand under the pivot.
function followspot({ length: L, width: W, pivot = 0.55 }: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const body = new Path().poly([
    [-h * 0.8, yF],
    [h * 0.8, yF],
    [h * 0.8, yF + L * 0.4],
    [h, yF + L * 0.45],
    [h, yR - L * 0.06],
    [h * 0.3, yR - L * 0.06],
    [h * 0.3, yR],
    [-h * 0.3, yR],
    [-h * 0.3, yR - L * 0.06],
    [-h, yR - L * 0.06],
    [-h, yF + L * 0.45],
    [-h * 0.8, yF + L * 0.4],
  ]);
  const det = new Path();
  det.line(-h * 0.8, yF + L * 0.07, h * 0.8, yF + L * 0.07);
  det.line(-h * 0.8, yF + L * 0.22, h * 0.8, yF + L * 0.22);
  det.circle(0, 0, h * 0.45);
  return finish(body, det, { x: 0, y: yF + L * 0.72, r: h * 0.85 });
}

// ------------------------------------------------------------ other devices

// Hazer, smoke machine or low fog machine: a box with an outlet and a wavy line.
function atmosphere({
  length: L,
  width: W,
  waves = 2,
  outlet = 0.3,
  pivot = 0.5,
}: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const o = h * outlet;
  const nz = L * 0.1;
  const body = new Path().poly([
    [-o, yF],
    [o, yF],
    [o, yF + nz],
    [h, yF + nz],
    [h, yR],
    [-h, yR],
    [-h, yF + nz],
    [-o, yF + nz],
  ]);
  const det = new Path();
  for (let w = 0; w < waves; w++) {
    const y = yF + nz + L * (0.14 + 0.12 * w);
    const seg = (h * 1.4) / 4;
    const r = seg * 0.6;
    det.M(-h * 0.7, y);
    for (let i = 1; i <= 4; i++) det.A(r, r, -h * 0.7 + seg * i, y, i % 2);
    det.pt(0, y - r * 0.4).pt(0, y + r * 0.4);
  }
  const top = yF + nz + L * (0.14 + 0.12 * waves);
  return finish(body, det, {
    x: 0,
    y: (top + yR) / 2,
    r: Math.min(h, (yR - top) / 2) * 0.9,
  });
}

function fan({ width: W }: SymbolSpec): Drawn {
  const r = W / 2;
  const body = new Path().circle(0, 0, r);
  const det = new Path();
  for (const a of [0, 120, 240]) {
    const t = (a * Math.PI) / 180;
    det.line(0, 0, r * 0.8 * Math.sin(t), -r * 0.8 * Math.cos(t));
  }
  det.circle(0, 0, r * 0.15);
  return finish(body, det, { x: 0, y: r * 0.45, r: r * 0.4 });
}

function mirrorBall({ width: W }: SymbolSpec): Drawn {
  const r = W / 2;
  const body = new Path().circle(0, 0, r);
  const det = new Path();
  for (const f of [-0.5, 0, 0.5]) {
    const c = r * Math.sqrt(1 - f * f);
    det.line(-c, r * f, c, r * f);
    det.line(r * f, -c, r * f, c);
  }
  return finish(body, det, { x: 0, y: 0, r: r * 0.45 });
}

// Practical: any ordinary lamp or fitting on stage. A circle with a cross.
function practical({ width: W }: SymbolSpec): Drawn {
  const r = W / 2;
  const body = new Path().circle(0, 0, r);
  const c = r * 0.707;
  const det = new Path().line(-c, -c, c, c).line(-c, c, c, -c);
  return finish(body, det, { x: 0, y: 0, r: r * 0.5 });
}

// Simple markers for kit that is not lighting.
function projector({ length: L, width: W, pivot = 0.5 }: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const s = L * 0.14;
  const body = new Path().poly([
    [-h * 0.3, yF],
    [h * 0.3, yF],
    [h * 0.3, yF + s],
    [h, yF + s],
    [h, yR],
    [-h, yR],
    [-h, yF + s],
    [-h * 0.3, yF + s],
  ]);
  const det = new Path()
    .line(-h * 0.3, yF + s, -h, yR)
    .line(h * 0.3, yF + s, h, yR);
  return finish(body, det, { x: 0, y: yF + L * 0.62, r: Math.min(h, L) * 0.3 });
}

function speaker({ length: L, width: W, pivot = 0.5 }: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const body = new Path().poly([
    [-h, yF],
    [h, yF],
    [h * 0.75, yR],
    [-h * 0.75, yR],
  ]);
  const det = new Path().poly(
    [
      [-h * 0.25, yF + L * 0.3],
      [-h * 0.6, yF],
      [h * 0.6, yF],
      [h * 0.25, yF + L * 0.3],
    ],
    false,
  );
  return finish(body, det, {
    x: 0,
    y: yF + L * 0.66,
    r: Math.min(h * 0.75, L * 0.3),
  });
}

// LED panel or soft light: a shallow box with a quilted face.
function panel({ length: L, width: W, pivot = 0.5 }: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const body = new Path().rect(-h, yF, h, yR, 5);
  const det = new Path();
  const g = Math.max(L * 0.22, 10);
  det.line(-h, yF + g, h, yF + g);
  for (let i = 1; i < 6; i++)
    det.line(-h + (W * i) / 6, yF, -h + (W * i) / 6, yF + g);
  return finish(body, det, {
    x: 0,
    y: (yF + g + yR) / 2,
    r: Math.min(h, (yR - yF - g) / 2) * 0.9,
  });
}

// -------------------------------------------------------------- accessories
// The origin of an accessory is where it meets the front of its light. It extends towards negative y.

function barnDoor({ width: W }: SymbolSpec): Drawn {
  const h = W / 2;
  const t = Math.max(W * 0.03, 4);
  const reach = W * 0.5;
  const leaf = (s: number) => [
    [s * h, 0],
    [s * (h + reach * 0.5), -reach],
    [s * (h + reach * 0.5 + t), -reach + t * 0.5],
    [s * (h + t), 0],
  ];
  const body = new Path().poly(leaf(1)).poly(leaf(-1));
  const det = new Path().line(-h, -t, h, -t);
  return finish(body, det, { x: 0, y: -reach / 2, r: h * 0.5 });
}

function topHat({ width: W, length: L, half = false }: SymbolSpec): Drawn {
  const h = W / 2;
  const body = new Path().rect(-h, -L, h, 0);
  const det = new Path();
  if (half) det.line(-h, -L, h, 0);
  return finish(body, det, { x: 0, y: -L / 2, r: Math.min(h, L / 2) * 0.8 });
}

function scroller({ width: W, length: L }: SymbolSpec): Drawn {
  const h = W / 2;
  const body = new Path().rect(-h, -L, h, 0, 4);
  const r = L * 0.3;
  const det = new Path()
    .circle(-h + r * 1.4, -L / 2, r)
    .circle(h - r * 1.4, -L / 2, r);
  return finish(body, det, {
    x: 0,
    y: -L / 2,
    r: Math.min(h - r * 2.6, L / 2) * 0.9,
  });
}

// Marks for things fitted inside a profile. Drawn beside the light, not to size.
function mark({ width: W, kind }: SymbolSpec): Drawn {
  const r = W / 2;
  const body = new Path().circle(0, 0, r);
  const det = new Path();
  if (kind === "iris") {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const b = a + Math.PI / 2.4;
      det.line(
        r * Math.cos(a),
        r * Math.sin(a),
        r * 0.35 * Math.cos(b),
        r * 0.35 * Math.sin(b),
      );
    }
  } else if (kind === "gobo" || kind === "rotator") {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      det.line(
        -r * 0.6 * Math.cos(a),
        -r * 0.6 * Math.sin(a),
        r * 0.6 * Math.cos(a),
        r * 0.6 * Math.sin(a),
      );
    }
    if (kind === "rotator") {
      const R = r * 1.3;
      det
        .M(-R * 0.707, -R * 0.707)
        .A(R, R, R * 0.707, -R * 0.707)
        .pt(0, -R);
      det.L(R * 0.707 - r * 0.3, -R * 0.707 - r * 0.05);
    }
  } else if (kind === "donut") {
    det.circle(0, 0, r * 0.45);
  }
  return finish(body, det, { x: 0, y: 0, r: r * 0.3 });
}

// ------------------------------------------------------------ moving lights

// Moving head: a base with the head over it. The hanging point is the centre of the base.
// The outline is the base and whatever of the head reaches past it. The rest of the head is detail.
function movingHead({
  width: HW,
  length: HL,
  head = "spot",
  ...p
}: SymbolSpec): Drawn {
  const bw = (p.baseWidth ?? HW * 1.2) / 2;
  const bd = (p.baseDepth ?? HW * 1.2) / 2;
  const r = HW / 2;
  const body = new Path();
  const det = new Path();
  if (head === "wash") {
    if (r >= bw) {
      body.circle(0, 0, r);
      det.rect(-bw, -bd, bw, bd);
    } else if (r > bd) {
      const xi = Math.sqrt(r * r - bd * bd);
      body
        .M(-bw, -bd)
        .L(-xi, -bd)
        .A(r, r, xi, -bd)
        .pt(0, -r)
        .L(bw, -bd)
        .L(bw, bd);
      body.L(xi, bd).A(r, r, -xi, bd).pt(0, r).L(-bw, bd).Z();
      det.M(xi, -bd).A(r, r, xi, bd).M(-xi, bd).A(r, r, -xi, -bd);
    } else {
      body.rect(-bw, -bd, bw, bd);
      det.circle(0, 0, r);
    }
    det.circle(0, 0, r * 0.72);
  } else {
    // A capsule: flat at the front, round at the back.
    const yF = -HL * 0.58;
    const yB = HL * 0.42;
    const c = Math.min(r * 0.8, HL * 0.3);
    const yC = yB - c;
    if (r >= bw) {
      body.M(-r, yF).L(r, yF).L(r, yC).A(r, c, -r, yC).pt(0, yB).Z();
      det.rect(-bw, -bd, bw, bd);
    } else {
      body.M(-bw, -bd);
      if (yF < -bd) body.L(-r, -bd).L(-r, yF).L(r, yF).L(r, -bd);
      else det.line(-r, yF, r, yF);
      body.L(bw, -bd).L(bw, bd);
      if (yB > bd) {
        if (yC >= bd) body.L(r, bd).L(r, yC).A(r, c, -r, yC).L(-r, bd);
        else {
          const xi = r * Math.sqrt(1 - ((bd - yC) / c) ** 2);
          body.L(xi, bd).A(r, c, -xi, bd);
        }
        body.pt(0, yB);
      } else det.M(r, yC).A(r, c, -r, yC).pt(0, yB);
      body.L(-bw, bd).Z();
      const s0 = Math.max(yF, -bd);
      const s1 = Math.min(yC, bd);
      det.line(r, s0, r, s1).line(-r, s0, -r, s1);
    }
    const yl = yF + HL * 0.1;
    if (head === "beam" || head === "hybrid")
      det.bow(-r * 0.85, r * 0.85, yF, -HL * 0.09);
    if (head !== "beam") det.line(-r, yl, r, yl);
    if (head === "profile" || head === "hybrid") {
      const t = HW * 0.1;
      const yt = yF + HL * 0.24;
      det.line(r, yt, r + t, yt).line(-r, yt, -r - t, yt);
    }
  }
  return finish(body, det, {
    x: 0,
    y: head === "wash" ? 0 : HL * 0.04,
    r: r * 0.62,
  });
}

// Scanner: a long body with a mirror at the front.
function scanner({ length: L, width: W, pivot = 0.6 }: SymbolSpec): Drawn {
  const yF = -pivot * L;
  const yR = yF + L;
  const h = W / 2;
  const yM = yF + L * 0.14;
  const body = new Path().poly([
    [-h * 0.3, yF],
    [h * 0.3, yF],
    [h * 0.7, yM],
    [h, yM],
    [h, yR],
    [-h, yR],
    [-h, yM],
    [-h * 0.7, yM],
  ]);
  const det = new Path()
    .line(-h * 0.3, yF + L * 0.11, h * 0.3, yF + L * 0.03)
    .line(-h * 0.7, yM, h * 0.7, yM);
  return finish(body, det, {
    x: 0,
    y: (yM + yR) / 2,
    r: Math.min(h, L * 0.4) * 0.9,
  });
}

// A bar of PAR cans sold and rigged as one unit.
function parBar({
  width: W,
  cans = 4,
  canWidth = 220,
  canLength = 400,
}: SymbolSpec): Drawn {
  const body = new Path();
  const det = new Path();
  const pitch = W / cans;
  const h = canWidth / 2;
  const cap = canLength * 0.3;
  const yF = -canLength * 0.45;
  const yR = yF + canLength;
  for (let i = 0; i < cans; i++) {
    const cx = -W / 2 + pitch * (i + 0.5);
    body
      .M(cx - h, yF)
      .L(cx + h, yF)
      .L(cx + h, yR - cap)
      .A(h, cap, cx - h, yR - cap)
      .Z()
      .pt(cx, yR);
    det.line(cx - h, yF + canLength * 0.08, cx + h, yF + canLength * 0.08);
    // The bar itself, between one can and the next.
    const x0 = i ? cx - pitch + h : -W / 2;
    det
      .poly(
        [
          [x0, -24],
          [cx - h, -24],
        ],
        false,
      )
      .poly(
        [
          [x0, 24],
          [cx - h, 24],
        ],
        false,
      );
    if (i === cans - 1)
      det.poly(
        [
          [cx + h, -24],
          [W / 2, -24],
          [W / 2, 24],
          [cx + h, 24],
        ],
        false,
      );
    if (!i) det.line(x0, -24, x0, 24);
  }
  return finish(body, det, {
    x: -W / 2 + pitch * 0.5,
    y: (yF + yR - cap) / 2,
    r: h * 0.85,
  });
}

// --- Things that aren't lights: staging, sound, screens, desks and the small things with them ---

/** A staging platform: its edge, a cross from corner to corner, and a pocket for a leg in each corner. */
function deck({ length: L, width: W }: SymbolSpec): Drawn {
  const h = W / 2;
  const d = L / 2;
  const body = new Path().rect(-h, -d, h, d);
  const det = new Path().line(-h, -d, h, d).line(-h, d, h, -d);
  const leg = 60;
  const inset = 20;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const x = sx * (h - inset - leg / 2);
      const y = sy * (d - inset - leg / 2);
      det.rect(x - leg / 2, y - leg / 2, x + leg / 2, y + leg / 2);
    }
  return finish(body, det, { x: 0, y: d * 0.55, r: Math.min(h, d) * 0.2 });
}

/** A platform's leg, seen from above: its square section, and the sweep of a castor where it has one. */
function leg({ width: W, kind }: SymbolSpec): Drawn {
  const h = W / 2;
  const body = new Path().rect(-h, -h, h, h);
  const det = new Path();
  if (kind === "wheel") det.circle(0, 0, 50);
  else det.line(-h, -h, h, h).line(-h, h, h, -h);
  return finish(body, det, { x: 0, y: 0, r: h * 0.3 });
}

/** A handrail: its tube, with a tick where each post stands. */
function rail({ length: L, width: W }: SymbolSpec): Drawn {
  const h = W / 2;
  const d = L / 2;
  const body = new Path().rect(-h, -d, h, d);
  const det = new Path();
  for (const x of [-h + d, 0, h - d]) det.line(x, -d * 3.5, x, d * 3.5);
  return finish(body, det, { x: h * 0.5, y: 0, r: d * 0.8 });
}

/** A case, rack, trolley or subwoofer: a box, with lines that say which. */
function box({ length: L, width: W, kind }: SymbolSpec): Drawn {
  const h = W / 2;
  const d = L / 2;
  const m = Math.min(W, L);
  const body = new Path().rect(-h, -d, h, d, m * 0.03);
  const det = new Path();
  if (kind === "rack") {
    det.line(-h, -d + L * 0.08, h, -d + L * 0.08);
    det.line(-h, d - L * 0.08, h, d - L * 0.08);
    for (const sx of [-1, 1]) {
      const x = sx * (h - m * 0.09);
      det.rect(x - m * 0.03, -d + L * 0.11, x + m * 0.03, -d + L * 0.2);
    }
  } else if (kind === "trolley") {
    for (let i = 1; i < 6; i++)
      det.line(-h, -d + (L * i) / 6, h, -d + (L * i) / 6);
  } else if (kind === "sub") {
    det.circle(0, 0, m * 0.36);
    det.line(-h, -d + L * 0.06, h, -d + L * 0.06);
  } else {
    const c = m * 0.14;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        det.line(sx * (h - c), sy * d, sx * h, sy * (d - c));
    for (const sx of [-1, 1])
      det.rect(
        sx * h * 0.5 - m * 0.05,
        -d,
        sx * h * 0.5 + m * 0.05,
        -d + m * 0.07,
      );
  }
  return finish(body, det, { x: 0, y: d * 0.45, r: m * 0.12 });
}

/** A control desk: faders along the operator's edge, at the back, and a strip for its screens or meters. */
function desk({ length: L, width: W, cells }: SymbolSpec): Drawn {
  const h = W / 2;
  const d = L / 2;
  const body = new Path().rect(-h, -d, h, d, Math.min(W, L) * 0.04);
  const det = new Path().line(-h, -d + L * 0.28, h, -d + L * 0.28);
  const count = cells ?? Math.max(4, Math.min(24, Math.round(W / 40)));
  const step = (W * 0.86) / count;
  for (let i = 0; i < count; i++) {
    const x = -W * 0.43 + step * (i + 0.5);
    det.line(x, d - L * 0.4, x, d - L * 0.1);
  }
  return finish(body, det, { x: 0, y: -d + L * 0.14, r: L * 0.1 });
}

/** A screen from above: the thin panel, a mark on the side you watch from, and its stand. */
function display({
  length: L,
  width: W,
  baseWidth,
  baseDepth,
}: SymbolSpec): Drawn {
  const h = W / 2;
  const d = L / 2;
  const body = new Path().rect(-h, -d, h, d);
  const tick = Math.min(W * 0.06, 40);
  const det = new Path().poly(
    [
      [-tick, -d],
      [0, -d - tick * 1.2],
      [tick, -d],
    ],
    false,
  );
  if (baseWidth && baseDepth)
    det.rect(-baseWidth / 2, -baseDepth / 2, baseWidth / 2, baseDepth / 2);
  return finish(body, det, { x: h * 0.5, y: 0, r: d * 0.8 });
}

/** A unit that sits in a rack or on a shelf: its front panel, its sockets, and aerials on a receiver. */
function unit({ length: L, width: W, cells = 0, kind }: SymbolSpec): Drawn {
  const h = W / 2;
  const d = L / 2;
  const body = new Path().rect(-h, -d, h, d, Math.min(W, L) * 0.04);
  const det = new Path().line(-h, -d + L * 0.12, h, -d + L * 0.12);
  const r = Math.min((W * 0.35) / Math.max(cells, 1), L * 0.12);
  for (let i = 0; i < cells; i++)
    det.circle(-W * 0.4 + ((W * 0.8) / cells) * (i + 0.5), -d + L * 0.4, r);
  if (kind === "receiver")
    for (const sx of [-1, 1])
      det.line(sx * h * 0.8, d, sx * h * 1.15, d + L * 0.6);
  return finish(body, det, { x: 0, y: d * 0.5, r: Math.min(W, L) * 0.12 });
}

/** A small item, drawn as a picture of itself inside a square of the given width. */
function icon({ width: W, kind, cells = 2 }: SymbolSpec): Drawn {
  const u = W / 100;
  const body = new Path();
  const det = new Path();
  const s = (pts: number[][]) => pts.map(([x, y]) => [x * u, y * u]);
  switch (kind) {
    case "handheld":
      body.circle(0, -34 * u, 16 * u);
      body.poly(
        s([
          [-10, -18],
          [10, -18],
          [6, 50],
          [-6, 50],
        ]),
      );
      det.line(-15 * u, -34 * u, 15 * u, -34 * u);
      break;
    case "headset":
      body.circle(-30 * u, -32 * u, 7 * u);
      det
        .M(-36 * u, 8 * u)
        .A(36 * u, 36 * u, 36 * u, 8 * u, 0)
        .pt(0, 44 * u);
      det.line(-36 * u, 8 * u, -31 * u, -25 * u);
      break;
    case "bodypack":
      body.rect(-30 * u, -25 * u, 30 * u, 50 * u, 5 * u);
      det.line(-18 * u, -25 * u, -18 * u, -50 * u);
      det.rect(-16 * u, -12 * u, 16 * u, 8 * u);
      break;
    case "pouch":
      body.rect(-30 * u, -45 * u, 30 * u, 45 * u, 8 * u);
      det.bow(-30 * u, 30 * u, -18 * u, 12 * u);
      det.line(0, -4 * u, 0, 6 * u);
      break;
    case "battery":
      body.rect(-25 * u, -40 * u, 25 * u, 45 * u, 4 * u);
      det.rect(-10 * u, -50 * u, 10 * u, -40 * u);
      det.line(-9 * u, -18 * u, 9 * u, -18 * u).line(0, -27 * u, 0, -9 * u);
      det.line(-9 * u, 28 * u, 9 * u, 28 * u);
      break;
    case "charger":
      body.rect(-45 * u, -30 * u, 45 * u, 30 * u, 5 * u);
      det.rect(-35 * u, -18 * u, -5 * u, 18 * u);
      det.rect(5 * u, -18 * u, 35 * u, 18 * u);
      break;
    case "antenna":
      body.rect(-8 * u, 30 * u, 8 * u, 50 * u);
      det.line(0, 30 * u, 0, -50 * u);
      det.bow(-22 * u, 22 * u, -30 * u, -10 * u);
      det.bow(-36 * u, 36 * u, -22 * u, -16 * u);
      break;
    case "strap":
      body.rect(-20 * u, -14 * u, 20 * u, 14 * u, 3 * u);
      det.circle(0, 0, 46 * u);
      det.line(-20 * u, 0, 20 * u, 0);
      break;
    case "adapter":
      body.rect(-12 * u, -50 * u, 12 * u, 30 * u, 5 * u);
      det.line(-12 * u, -30 * u, 12 * u, -30 * u);
      det.line(0, 30 * u, 0, 50 * u);
      break;
    case "clamp":
      body.poly(
        s([
          [-40, -30],
          [40, -30],
          [40, -10],
          [-15, -10],
          [-15, 10],
          [40, 10],
          [40, 30],
          [-40, 30],
        ]),
      );
      det.line(25 * u, -45 * u, 25 * u, 45 * u);
      break;
    case "railClamp":
      body.rect(-38 * u, -20 * u, 38 * u, 20 * u, 5 * u);
      det.circle(-18 * u, 0, 13 * u).circle(18 * u, 0, 13 * u);
      break;
    case "tubeAdapter":
      body.rect(-30 * u, -30 * u, 30 * u, 30 * u);
      det.circle(0, 0, 22 * u);
      break;
    case "holder":
      body.poly(
        s([
          [-35, -30],
          [35, -30],
          [35, -10],
          [-15, -10],
          [-15, 30],
          [-35, 30],
        ]),
      );
      det.circle(15 * u, 12 * u, 16 * u);
      break;
    case "legClamp": {
      const rows = cells === 4 ? 2 : 1;
      const d = rows === 2 ? 50 * u : 25 * u;
      body.rect(-50 * u, -d, 50 * u, d, 4 * u);
      for (let row = 0; row < rows; row++)
        for (const sx of [-1, 1]) {
          const y = rows === 2 ? (row ? 25 : -25) * u : 0;
          det.rect(
            sx * 25 * u - 18 * u,
            y - 18 * u,
            sx * 25 * u + 18 * u,
            y + 18 * u,
          );
        }
      break;
    }
    default:
      body.rect(-40 * u, -40 * u, 40 * u, 40 * u, 6 * u);
  }
  return finish(body, det, { x: 0, y: 0, r: 5 * u });
}

const families = {
  profile,
  fresnel,
  pc,
  par,
  ledPar,
  flood,
  cyc,
  batten,
  blinder,
  strobe,
  movingHead,
  scanner,
  followspot,
  atmosphere,
  fan,
  mirrorBall,
  practical,
  projector,
  speaker,
  parBar,
  panel,
  barnDoor,
  topHat,
  scroller,
  mark,
  deck,
  leg,
  rail,
  box,
  desk,
  display,
  unit,
  icon,
};

export type SymbolFamily = keyof typeof families;

/** Draws a symbol from its family and size. */
export function drawSymbol(spec: SymbolSpec): Drawn {
  return families[spec.family](spec);
}
