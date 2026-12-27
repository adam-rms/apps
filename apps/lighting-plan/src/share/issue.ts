// The copy of a plan a public link shows. A link never shows the plan being worked on: it shows a
// copy issued when the link is made, or when the member issues it again, so people outside the
// organisation see what was meant for them and not work in progress.
//
// The copy holds only what's shared. Layers that aren't printed are left out with everything on
// them, its links to AdamRMS stock are taken out, its pictures are put inside it, and without the paperwork a fixture keeps only what the drawing itself shows.
import {
  FIXTURE_FIELDS,
  readPlan,
  writePlan,
  type Fixture,
  type FixtureField,
  type PlanDocument,
} from "../model";

export const SHARE_FORMAT = "adamrms-lighting-plan-issue";
export const SHARE_VERSION = 1;

export interface IssueOptions {
  /** Whether people with the link can open the fixture table and reports. */
  paperwork: boolean;
}

export interface IssuedPlan {
  plan: PlanDocument;
  paperwork: boolean;
  /** When this copy was made, as an ISO 8601 time. */
  issuedAt: string;
  /** The plan's pictures as `data:` addresses, by the names the plan's backdrops and logo use. */
  pictures: Record<string, string>;
}

/** The fields a fixture's own text is in, by the label that shows them. */
const blank = (fixture: Fixture, field: FixtureField): void => {
  if (field === "address") {
    fixture.address = null;
    fixture.universe = null;
  } else fixture[field] = "";
};

/**
 * The plan as people with a link see it. `pictureNames` gives each picture file the name it has
 * inside the copy, so the copy says nothing about the organisation's files.
 */
export function issuedCopy(
  plan: PlanDocument,
  options: IssueOptions,
  pictureNames: ReadonlyMap<string, string> = new Map(),
): PlanDocument {
  const copy = structuredClone(plan);
  // A layer that isn't printed isn't shared either: nothing on it is in the copy. The rest are
  // shown, as they are in the PDF, whether or not the editor had them hidden.
  if (copy.layers.some((layer) => layer.printed)) {
    const kept = new Set(
      copy.layers.filter((layer) => layer.printed).map((layer) => layer.id),
    );
    const shared = <T extends { layerId: string }>(items: T[]) =>
      items.filter((item) => kept.has(item.layerId));
    copy.layers = copy.layers.filter((layer) => kept.has(layer.id));
    copy.positions = shared(copy.positions);
    copy.fixtures = shared(copy.fixtures);
    copy.shapes = shared(copy.shapes);
    copy.notes = shared(copy.notes);
    copy.backdrops = shared(copy.backdrops);
  }
  for (const layer of copy.layers) layer.visible = true;
  const rename = (fileUuid: string) => pictureNames.get(fileUuid) ?? fileUuid;

  for (const type of copy.fixtureTypes) type.assetTypeUuid = null;
  const labelled = new Map(
    copy.fixtureTypes.map((type) => [
      type.id,
      new Set(type.labels.map((slot) => slot.field)),
    ]),
  );
  for (const fixture of copy.fixtures) {
    fixture.assetUuid = null;
    if (options.paperwork) continue;
    // Without the paperwork, only what's written beside the fixture on the drawing stays.
    const shown = labelled.get(fixture.typeId) ?? new Set();
    for (const field of FIXTURE_FIELDS)
      if (!shown.has(field) || fixture.hiddenLabels.includes(field))
        blank(fixture, field);
    fixture.mode = "";
    fixture.focusNote = "";
    fixture.accessories = [];
    fixture.custom = {};
    for (const cell of fixture.otherCells) {
      if (!shown.has("channel")) cell.channel = "";
      if (!shown.has("dimmer")) cell.dimmer = "";
      if (!shown.has("circuit")) cell.circuit = "";
      if (!shown.has("colour")) cell.colour = "";
      if (!shown.has("address")) {
        cell.address = null;
        cell.universe = null;
      }
    }
  }
  for (const backdrop of copy.backdrops)
    backdrop.file = { on: "project", fileUuid: rename(backdrop.file.fileUuid) };
  const pages = [copy.page, ...copy.sheets.map((sheet) => sheet.page)];
  for (const page of pages)
    if (page.titleBlock.logoFileUuid)
      page.titleBlock.logoFileUuid = rename(page.titleBlock.logoFileUuid);
  return copy;
}

/** The picture files a plan draws: its backdrops and the logos in its title blocks. */
export function planPictures(
  plan: PlanDocument,
): { on: "project" | "venue"; fileUuid: string }[] {
  const pages = [plan.page, ...plan.sheets.map((sheet) => sheet.page)];
  const all = [
    ...plan.backdrops.map((backdrop) => backdrop.file),
    ...pages.flatMap((page) =>
      page.titleBlock.logoFileUuid
        ? [{ on: "project" as const, fileUuid: page.titleBlock.logoFileUuid }]
        : [],
    ),
  ];
  return all.filter(
    (file, index) =>
      all.findIndex((other) => other.fileUuid === file.fileUuid) === index,
  );
}

/** What's kept in the file a link shows. */
export function writeIssue(issued: IssuedPlan) {
  return {
    format: SHARE_FORMAT,
    version: SHARE_VERSION,
    issuedAt: issued.issuedAt,
    paperwork: issued.paperwork,
    document: writePlan(issued.plan),
    pictures: issued.pictures,
  };
}

export type ReadIssueResult =
  | ({ ok: true } & IssuedPlan)
  | { ok: false; reason: "NOT_A_PLAN" | "NEWER_VERSION" | "INVALID" };

/** Reads what `writeIssue` wrote. Nothing in it is trusted: the plan is checked as any plan is. */
export function readIssue(raw: unknown): ReadIssueResult {
  const file = raw as {
    format?: unknown;
    version?: unknown;
    issuedAt?: unknown;
    paperwork?: unknown;
    document?: unknown;
    pictures?: unknown;
  };
  if (file?.format !== SHARE_FORMAT) return { ok: false, reason: "NOT_A_PLAN" };
  if (typeof file.version !== "number" || file.version > SHARE_VERSION)
    return { ok: false, reason: "NEWER_VERSION" };
  const read = readPlan(file.document);
  if (!read.ok) return read;
  const pictures: Record<string, string> = {};
  if (file.pictures && typeof file.pictures === "object")
    for (const [name, address] of Object.entries(file.pictures))
      // Only pictures, as data: nothing a browser would fetch.
      if (
        typeof address === "string" &&
        /^data:image\/(png|jpeg|webp);base64,/.test(address)
      )
        pictures[name] = address;
  return {
    ok: true,
    plan: read.plan,
    paperwork: file.paperwork === true,
    issuedAt: typeof file.issuedAt === "string" ? file.issuedAt : "",
    pictures,
  };
}
