// The Stairville Tour Stage range. Item numbers are Thomann's, and identify each part in saved plans, so
// never change one. Weights come from the Tour Stage assembly instructions and Thomann's listings; treat
// them as approximate. Everything is counted in single pieces: some parts are sold in sets or packs, and
// pieces get broken and thrown away.

export type Group =
  | "platform"
  | "support"
  | "rail"
  | "rail-acc"
  | "connector"
  | "stair"
  | "stair-acc";

export const GROUP_LABELS: Record<Group, string> = {
  platform: "Platforms",
  support: "Legs & wheels",
  rail: "Handrails",
  "rail-acc": "Handrail accessories",
  connector: "Connectors",
  stair: "Stairs",
  "stair-acc": "Stair accessories",
};

/** Platform outline in its own frame: rect, right triangle (right angle top-left for "tri-l", top-right for "tri-r") or quarter circle. */
export type ShapeKind = "rect" | "tri-l" | "tri-r" | "quarter";

export interface Item {
  no: string;
  name: string;
  /** Short label used on drawings. */
  short: string;
  group: Group;
  /** kg per piece */
  weight?: number;
  note?: string;
  // platform
  shape?: ShapeKind;
  w?: number;
  d?: number;
  /** Load-rated (TÜV) standard formats; the others are decorative. */
  rated?: boolean;
  // support
  height?: number;
  minHeight?: number;
  maxHeight?: number;
  wheel?: boolean;
}

export const CATALOGUE: Item[] = [
  // Platforms
  {
    no: "295737",
    name: "Stairville Tour Stage Platform 2x1m ODW",
    short: "2x1",
    group: "platform",
    weight: 33,
    shape: "rect",
    w: 200,
    d: 100,
    rated: true,
  },
  {
    no: "462002",
    name: "Stairville Tour Stage Platform 1,5x1m ODW",
    short: "1.5x1",
    group: "platform",
    weight: 27,
    shape: "rect",
    w: 150,
    d: 100,
  },
  {
    no: "295854",
    name: "Stairville Tour Stage Platform 1x1m ODW",
    short: "1x1",
    group: "platform",
    weight: 17.7,
    shape: "rect",
    w: 100,
    d: 100,
    rated: true,
  },
  {
    no: "448737",
    name: "Stairville Tour Stage Platform 2x0.5m ODW",
    short: "2x0.5",
    group: "platform",
    weight: 19,
    shape: "rect",
    w: 200,
    d: 50,
  },
  {
    no: "519650",
    name: "Stairville Tour Stage Platf. 1,5x0,5m ODW",
    short: "1.5x0.5",
    group: "platform",
    weight: 16,
    shape: "rect",
    w: 150,
    d: 50,
  },
  {
    no: "448742",
    name: "Stairville Tour Stage Platform 1x0.5m ODW",
    short: "1x0.5",
    group: "platform",
    weight: 12,
    shape: "rect",
    w: 100,
    d: 50,
  },
  {
    no: "443327",
    name: "Stairville Tour Stage Triangle 1x1m ODW",
    short: "Tri 1x1",
    group: "platform",
    weight: 11.5,
    shape: "tri-l",
    w: 100,
    d: 100,
  },
  {
    no: "443325",
    name: "Stairville Tour Stage Triangle 2x1m L ODW",
    short: "Tri 2x1 L",
    group: "platform",
    weight: 26.5,
    shape: "tri-l",
    w: 200,
    d: 100,
  },
  {
    no: "443326",
    name: "Stairville Tour Stage Triangle 2x1m R ODW",
    short: "Tri 2x1 R",
    group: "platform",
    weight: 26.5,
    shape: "tri-r",
    w: 200,
    d: 100,
  },
  {
    no: "464993",
    name: "Stairville Tour Stage Circular 1x1m ODW",
    short: "Circ 1x1",
    group: "platform",
    weight: 15,
    shape: "quarter",
    w: 100,
    d: 100,
  },

  // Legs and wheels
  {
    no: "452010",
    name: "Stairville Tour Stage Leg 20cm",
    short: "Legs 20cm",
    group: "support",
    height: 20,
    note: "Sold in sets of 4.",
  },
  {
    no: "458589",
    name: "Stairville Tour Stage Leg 30cm",
    short: "Legs 30cm",
    group: "support",
    height: 30,
    note: "Sold in sets of 4.",
  },
  {
    no: "452011",
    name: "Stairville Tour Stage Leg 40cm",
    short: "Legs 40cm",
    group: "support",
    height: 40,
    note: "Sold in sets of 4.",
  },
  {
    no: "458591",
    name: "Stairville Tour Stage Leg 50cm",
    short: "Legs 50cm",
    group: "support",
    height: 50,
    note: "Sold in sets of 4.",
  },
  {
    no: "452012",
    name: "Stairville Tour Stage Leg 60cm",
    short: "Legs 60cm",
    group: "support",
    height: 60,
    note: "Sold in sets of 4.",
  },
  {
    no: "452013",
    name: "Stairville Tour Stage Leg 80cm",
    short: "Legs 80cm",
    group: "support",
    height: 80,
    note: "Sold in sets of 4.",
  },
  {
    no: "452009",
    name: "Stairville Tour Stage Leg 100cm",
    short: "Legs 100cm",
    group: "support",
    height: 100,
    note: "Sold in sets of 4.",
  },
  {
    no: "452331",
    name: "Stairville Tour Stage Tele Leg 40-60cm",
    short: "Tele 40–60",
    group: "support",
    minHeight: 40,
    maxHeight: 60,
    note: "Sold in sets of 4.",
  },
  {
    no: "452332",
    name: "Stairville Tour Stage Tele Leg 60-100cm",
    short: "Tele 60–100",
    group: "support",
    minHeight: 60,
    maxHeight: 100,
    note: "Sold in sets of 4.",
  },
  {
    no: "452333",
    name: "Stairville Tour Stage Tele Leg 80-140cm",
    short: "Tele 80–140",
    group: "support",
    minHeight: 80,
    maxHeight: 140,
    note: "Sold in sets of 4.",
  },
  {
    no: "368986",
    name: "Stairville Tour Stage Leg Wheel 30cm",
    short: "Wheels 30cm",
    group: "support",
    height: 30,
    wheel: true,
    note: "Braked castor. Makes a single platform mobile; for joined platforms use Rollriser wheels.",
  },
  {
    no: "368984",
    name: "Stairville Tour Stage Leg Wheel 40cm",
    short: "Wheels 40cm",
    group: "support",
    height: 40,
    wheel: true,
    note: "Braked castor. Makes a single platform mobile; for joined platforms use Rollriser wheels.",
  },
  {
    no: "439958",
    name: "Stairville Tour Stage Rollriser Wheel 1",
    short: "Rollriser 1",
    group: "support",
    weight: 2,
    note: "Goes under one leg, adds 13cm.",
  },
  {
    no: "439965",
    name: "Stairville Tour Stage Rollriser Wheel 2",
    short: "Rollriser 2",
    group: "support",
    weight: 2.7,
    note: "Goes under two neighbouring legs, adds 13cm.",
  },

  // Handrails
  {
    no: "485819",
    name: "Stairville Tour Stage Handrail 2m Mk2 Bk",
    short: "Rail 2m",
    group: "rail",
    weight: 4.5,
    w: 200,
    note: "Includes two mounting brackets.",
  },
  {
    no: "485812",
    name: "Stairville Tour Stage Handrail 1m Mk2 Bk",
    short: "Rail 1m",
    group: "rail",
    weight: 2.8,
    w: 100,
    note: "Includes two mounting brackets.",
  },
  {
    no: "485811",
    name: "Stairville Tour Stage Handrail Clamp Bk",
    short: "Rail clamp",
    group: "rail-acc",
    weight: 0.81,
    note: "Joins two neighbouring handrails.",
  },
  {
    no: "499258",
    name: "Stairville Tour Stage Railing Holder 2 Bk",
    short: "Railing holder",
    group: "rail-acc",
    weight: 0.7,
    note: "Spare: every handrail comes with two.",
  },

  // Connectors
  {
    no: "571346",
    name: "Stairville Tour Stage Assembly Clamp",
    short: "Assembly clamp",
    group: "connector",
    weight: 0.34,
    note: "Frame connector holding neighbouring platforms together. Sold in packs of 4, 10 or 20.",
  },
  {
    no: "520324",
    name: "Stairville Tour Stage Self Leveling insert",
    short: "Self-levelling",
    group: "connector",
    note: "Wedge inserts that stop height differences between joined platforms. Sold in packs of 4.",
  },
  {
    no: "296473",
    name: "Stairville Tour Stage Leg Clamp 2",
    short: "Leg clamp 2",
    group: "connector",
    note: "Clamps two neighbouring legs.",
  },
  {
    no: "296474",
    name: "Stairville Tour Stage Leg Clamp 4",
    short: "Leg clamp 4",
    group: "connector",
    note: "Clamps four neighbouring legs.",
  },
  {
    no: "296477",
    name: "Stairville Tour/iX Stage Clamp Connector",
    short: "Clamp connector",
    group: "connector",
    note: "Quick connector for the outside guide rails.",
  },

  // Stairs
  {
    no: "467310",
    name: "Stairville iX/Tour Stage Stair 20cm",
    short: "Stair 20",
    group: "stair",
    weight: 8.5,
  },
  {
    no: "366097",
    name: "Stairville iX/Tour Stage Stair 20/40cm",
    short: "Stair 20/40",
    group: "stair",
    weight: 19.7,
  },
  {
    no: "448932",
    name: "Stairville iX/Tour Stage Stair Ext. 60cm",
    short: "Stair ext 60",
    group: "stair",
    weight: 12.2,
  },
  {
    no: "448936",
    name: "Stairville iX/Tour Stage Stair Ext. 80cm",
    short: "Stair ext 80",
    group: "stair",
    weight: 13.4,
  },
  {
    no: "296005",
    name: "Stairville Tour Stage VarioStair 40-60",
    short: "Vario 40–60",
    group: "stair",
    weight: 18,
  },
  {
    no: "296461",
    name: "Stairville Tour Stage VarioStair 60-100",
    short: "Vario 60–100",
    group: "stair",
    weight: 29.9,
  },
  {
    no: "296465",
    name: "Stairville Tour Stage VarioStair 80-120",
    short: "Vario 80–120",
    group: "stair",
    weight: 56,
  },
  {
    no: "442997",
    name: "Stairville Tour Stage VarioStair 100-140",
    short: "Vario 100–140",
    group: "stair",
    weight: 51,
  },
  {
    no: "485805",
    name: "Stairville iX/Tour Stage Stair Handrail B",
    short: "iX stair rail",
    group: "stair-acc",
    weight: 2.7,
    note: "For the modular stairs with 3 or more steps.",
  },
  {
    no: "591999",
    name: "Stairville Tour Stage VarioStair Rail Bk",
    short: "Vario stair rail",
    group: "stair-acc",
    weight: 3.8,
  },
  {
    no: "296468",
    name: "Stairville Tour Stage VarioStair Handrail",
    short: "Vario stair rail (silver)",
    group: "stair-acc",
    weight: 3.8,
  },
  {
    no: "499264",
    name: "Stairville Tour Stage Railing Holder 3 Bk",
    short: "Stair railing holder",
    group: "stair-acc",
    weight: 0.5,
    note: "Spare holder for the 3-step modular stair handrail.",
  },
];

export const ITEMS: Record<string, Item> = Object.fromEntries(
  CATALOGUE.map((i) => [i.no, i]),
);

export const item = (no: string): Item | undefined => ITEMS[no];

/** Stair builds: which catalogue items make them, the stage heights they suit and their footprint. */
export interface StairKind {
  id: string;
  label: string;
  /** Title for the palette card. */
  short: string;
  items: string[];
  minHeight: number;
  maxHeight: number;
  w: number;
  /** Depth out from the stage edge (approximate for the Vario stairs). */
  d: number;
  /** Handrail item that fits, if any. */
  rail?: string;
}

export const STAIRS: StairKind[] = [
  {
    id: "ix-1",
    label: "iX/Tour Stair 20cm (1 step)",
    short: "iX stair, 1 step",
    items: ["467310"],
    minHeight: 30,
    maxHeight: 40,
    w: 99,
    d: 35,
  },
  {
    id: "ix-2",
    label: "iX/Tour Stair 20/40cm (2 steps)",
    short: "iX stair, 2 steps",
    items: ["366097"],
    minHeight: 50,
    maxHeight: 60,
    w: 99,
    d: 68,
  },
  {
    id: "ix-3",
    label: "iX/Tour Stair 20/40 + Ext. 60 (3 steps)",
    short: "iX stair, 3 steps",
    items: ["366097", "448932"],
    minHeight: 70,
    maxHeight: 80,
    w: 99,
    d: 103,
    rail: "485805",
  },
  {
    id: "ix-4",
    label: "iX/Tour Stair 20/40 + Ext. 60 + Ext. 80 (4 steps)",
    short: "iX stair, 4 steps",
    items: ["366097", "448932", "448936"],
    minHeight: 90,
    maxHeight: 100,
    w: 99,
    d: 138,
    rail: "485805",
  },
  {
    id: "vario-40",
    label: "VarioStair 40–60",
    short: "VarioStair 40–60",
    items: ["296005"],
    minHeight: 40,
    maxHeight: 60,
    w: 78,
    d: 75,
    rail: "591999",
  },
  {
    id: "vario-60",
    label: "VarioStair 60–100",
    short: "VarioStair 60–100",
    items: ["296461"],
    minHeight: 60,
    maxHeight: 100,
    w: 78,
    d: 120,
    rail: "591999",
  },
  {
    id: "vario-80",
    label: "VarioStair 80–120",
    short: "VarioStair 80–120",
    items: ["296465"],
    minHeight: 80,
    maxHeight: 120,
    w: 78,
    d: 150,
    rail: "591999",
  },
  {
    id: "vario-100",
    label: "VarioStair 100–140",
    short: "VarioStair 100–140",
    items: ["442997"],
    minHeight: 100,
    maxHeight: 140,
    w: 75,
    d: 180,
    rail: "591999",
  },
];

export const STAIR_KINDS: Record<string, StairKind> = Object.fromEntries(
  STAIRS.map((s) => [s.id, s]),
);

export const PLATFORM_THICKNESS = 9;
export const ROLLRISER_HEIGHT = 13;
/** Support id meaning "no legs, platform straight on the floor". */
export const FLOOR = "floor";
