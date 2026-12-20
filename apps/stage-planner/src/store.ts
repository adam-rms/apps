import { create } from "./lib/createStore";
import { notifications } from "@mantine/notifications";
import type { Plan, Project, Tool, View } from "./types";
import { ITEMS } from "./catalogue";
import { analyse } from "./lib/analysis";
import { bom, hardShort } from "./lib/bom";
import { emptyPlan } from "./samples";
import { uid } from "./lib/util";
import { log } from "./log";
import { adamrms, AdamRMSError, errorMessage } from "./bridge";
import {
  deletePlanFile,
  loadAssetTypes,
  loadFloorPlan,
  loadParts,
  loadPlans,
  loadPrefs,
  loadStock,
  savePlan,
  savePrefs,
  type AssetTypeOption,
  type Parts,
  type PlanFile,
  type Prefs,
  type Stock,
} from "./data";

const HISTORY = 40;

/** The venue's floor plan, the one a plan can be drawn on. */
export const VENUE_ID = "venue";

interface State {
  status: "loading" | "ready" | "error";
  loadError: string | null;
  project: Project;
  past: Project[];
  future: Project[];
  /** Each saved plan's file, by plan ID. */
  planFiles: Record<string, PlanFile>;
  /** Plans changed since they were last saved, by ID. */
  unsaved: string[];
  saveState: "saved" | "pending" | "saving" | "error" | "conflict";
  /** The member can see the plans but not change them. */
  readOnly: boolean;
  parts: Parts;
  stock: Stock;
  /** The organisation's asset types, for the part mapping and thumbnails. */
  assetTypes: AssetTypeOption[];
  prefs: Prefs;
  view: View;
  tool: Tool;
  stairKind: string;
  /** Handrail the rail tool places. */
  railItem: string;
  selection: string[];
}

const blankProject = (): Project => {
  const plan = emptyPlan("Plan 1");
  return {
    inventory: {},
    allowOverInventory: false,
    gridCm: 50,
    venues: [],
    plans: [plan],
    activePlanId: plan.id,
  };
};

export const useStore = create<State>(() => ({
  status: "loading",
  loadError: null,
  project: blankProject(),
  past: [],
  future: [],
  planFiles: {},
  unsaved: [],
  saveState: "saved",
  readOnly: true,
  parts: { map: {}, version: null },
  stock: { owned: {}, free: null },
  assetTypes: [],
  prefs: { gridCm: 50, allowOverInventory: false, seenHelp: false },
  view: "design",
  tool: "select",
  stairKind: "auto",
  railItem: "485819",
  selection: [],
}));

const get = useStore.getState;
const set = useStore.setState;

export const activePlan = (p: Project): Plan =>
  p.plans.find((x) => x.id === p.activePlanId) ?? p.plans[0];

/**
 * What can be planned with: the pieces free during the project where it has dates, or else
 * everything owned. Parts with no asset type chosen count as none.
 */
const inventoryFrom = (stock: Stock) => stock.free ?? stock.owned;

/** Reads the project's plans, its venue's floor plan, the part mapping and stock, and the member's settings. */
export async function loadProjectPage() {
  const { context } = adamrms();
  try {
    const [plans, venue, parts, prefs, assetTypes] = await Promise.all([
      loadPlans(),
      context.storage.venueFiles === "read"
        ? loadFloorPlan("venue")
        : Promise.resolve(null),
      loadParts(),
      loadPrefs(),
      context.canCall["asset-types.list"]
        ? loadAssetTypes()
        : Promise.resolve([]),
    ]);
    const stock = await loadStock(parts.map, context.record.uuid).catch(
      (error) => {
        log("stock", "couldn't check stock", error);
        return { owned: {}, free: null } as Stock;
      },
    );
    const first = emptyPlan("Plan 1", venue?.record.cmPerPx ? VENUE_ID : null);
    const project: Project = {
      inventory: inventoryFrom(stock),
      allowOverInventory: prefs.allowOverInventory,
      gridCm: prefs.gridCm,
      venues: venue
        ? [
            {
              id: VENUE_ID,
              name: "Venue floor plan",
              image: venue.image,
              width: venue.record.width,
              height: venue.record.height,
              cmPerPx: venue.record.cmPerPx,
              scaleLine: venue.record.scaleLine,
            },
          ]
        : [],
      plans: plans.length ? plans.map((x) => x.plan) : [first],
      activePlanId: plans[0]?.plan.id ?? first.id,
    };
    set({
      status: "ready",
      project,
      planFiles: Object.fromEntries(plans.map((x) => [x.plan.id, x.file])),
      readOnly: !context.canWriteFiles,
      parts,
      stock,
      prefs,
      assetTypes,
    });
    log(
      "load",
      `${plans.length} plan(s)`,
      venue ? "with the venue's floor plan" : "no floor plan",
    );
  } catch (error) {
    set({ status: "error", loadError: errorMessage(error) });
  }
}

let warnedReadOnly = false;
function refuseReadOnly() {
  if (!get().readOnly) return false;
  if (!warnedReadOnly)
    notifications.show({
      color: "gray",
      message:
        "You can look at these plans, but not change them. Ask an administrator for access.",
    });
  warnedReadOnly = true;
  return true;
}

/** The IDs of plans that differ between two versions of the project. */
const changedPlans = (a: Project, b: Project) => {
  const ids = new Set<string>();
  const before = new Map(a.plans.map((p) => [p.id, p]));
  for (const p of b.plans) if (before.get(p.id) !== p) ids.add(p.id);
  return [...ids];
};

function markUnsaved(before: Project, after: Project) {
  const changed = changedPlans(before, after);
  if (!changed.length) return;
  set({
    unsaved: [...new Set([...get().unsaved, ...changed])],
    saveState: "pending",
  });
}

export function setProject(fn: (p: Project) => Project, undoable = true) {
  if (refuseReadOnly()) return;
  const { project, past } = get();
  const next = fn(project);
  if (next === project) return;
  set({
    project: next,
    ...(undoable
      ? { past: [...past.slice(-HISTORY + 1), project], future: [] }
      : {}),
  });
  markUnsaved(project, next);
}

let saving: Promise<void> | null = null;

/** Saves every plan changed since it was last saved, one file each. */
export function flushSave(): Promise<void> {
  if (saving)
    return saving.then(() => (get().unsaved.length ? flushSave() : undefined));
  const ids = get().unsaved;
  if (!ids.length) return Promise.resolve();
  set({ unsaved: [], saveState: "saving" });
  saving = (async () => {
    for (const id of ids) {
      const plan = get().project.plans.find((p) => p.id === id);
      if (!plan) continue;
      try {
        const file = await savePlan(plan, get().planFiles[id] ?? null);
        set({ planFiles: { ...get().planFiles, [id]: file } });
        log("save", plan.name, `version ${file.version}`);
      } catch (error) {
        console.error(error);
        const conflict =
          error instanceof AdamRMSError && error.code === "CONFLICT";
        set({
          unsaved: [...new Set([...get().unsaved, id])],
          saveState: conflict ? "conflict" : "error",
        });
        notifications.show({
          color: "red",
          title: conflict
            ? `Someone else changed “${plan.name}”`
            : `Couldn't save “${plan.name}”`,
          message: conflict
            ? "Reload the page to see their changes. Yours aren't saved."
            : errorMessage(error),
        });
        return;
      }
    }
    set({ saveState: get().unsaved.length ? "pending" : "saved" });
  })().finally(() => {
    saving = null;
  });
  return saving;
}

export function updatePrefs(patch: Partial<Prefs>) {
  const prefs = { ...get().prefs, ...patch };
  set({
    prefs,
    project: {
      ...get().project,
      gridCm: prefs.gridCm,
      allowOverInventory: prefs.allowOverInventory,
    },
  });
  savePrefs(prefs).catch((error) => log("prefs", "couldn't save", error));
}

/** After the part mapping changes: reads the stock again. */
export async function refreshStock(parts: Parts) {
  const stock = await loadStock(parts.map, adamrms().context.record.uuid);
  set({
    parts,
    stock,
    project: { ...get().project, inventory: inventoryFrom(stock) },
  });
}

/**
 * Changes the active plan. Unless the user has allowed planning beyond their stock, a change that
 * needs more platforms, legs, rails or stairs than are owned is refused. Returns whether it was applied.
 */
export function updatePlan(fn: (pl: Plan) => Plan, undoable = true): boolean {
  if (refuseReadOnly()) return false;
  const project = get().project;
  const plan = activePlan(project);
  const next = fn(plan);
  if (next === plan) return false;
  if (!project.allowOverInventory) {
    const before = hardShort(project, plan, analyse(plan));
    const after = hardShort(project, next, analyse(next));
    const worse = Object.keys(after).filter((k) => after[k] > (before[k] ?? 0));
    if (worse.length) {
      const lines = bom(project, next, analyse(next)).filter((l) =>
        worse.includes(l.no),
      );
      const what = lines
        .map(
          (l) =>
            `${ITEMS[l.no]?.short ?? l.label} (you have ${l.ownedPieces}, this needs ${l.pieces})`,
        )
        .join(", ");
      notifications.show({
        color: "red",
        title: "Not enough parts",
        message: `${what}. Choose their asset types in Stock, or turn on “Plan beyond our stock”.`,
      });
      log("plan", "refused: not enough", worse);
      return false;
    }
  }
  setProject(
    (p) => ({ ...p, plans: p.plans.map((x) => (x.id === plan.id ? next : x)) }),
    undoable,
  );
  return true;
}

export function undo() {
  const { past, project, future } = get();
  if (!past.length || refuseReadOnly()) return;
  const previous = past[past.length - 1];
  set({
    project: {
      ...previous,
      inventory: project.inventory,
      gridCm: project.gridCm,
      allowOverInventory: project.allowOverInventory,
    },
    past: past.slice(0, -1),
    future: [project, ...future],
    selection: [],
  });
  markUnsaved(project, previous);
}

export function redo() {
  const { past, project, future } = get();
  if (!future.length || refuseReadOnly()) return;
  const next = future[0];
  set({
    project: {
      ...next,
      inventory: project.inventory,
      gridCm: project.gridCm,
      allowOverInventory: project.allowOverInventory,
    },
    past: [...past, project],
    future: future.slice(1),
    selection: [],
  });
  markUnsaved(project, next);
}

export const select = (ids: string[]) => set({ selection: ids });
export const setView = (view: View) => set({ view });
export const setTool = (tool: Tool) =>
  set({ tool, selection: tool === "select" ? get().selection : [] });
export const setStairKind = (stairKind: string) => set({ stairKind });
export const setRailItem = (railItem: string) => set({ railItem });

export function openPlan(id: string) {
  set({ project: { ...get().project, activePlanId: id }, selection: [] });
}

/** Adding, copying and deleting plans can't be undone: each is a file on the project. */
function changePlans(fn: (p: Project) => Project) {
  if (refuseReadOnly()) return;
  const project = get().project;
  const next = fn(project);
  set({ project: next, past: [], future: [], selection: [] });
  markUnsaved(project, next);
}

export function newPlan(name: string) {
  const cur = activePlan(get().project);
  const pl = emptyPlan(name, cur?.venueId ?? null);
  changePlans((p) => ({ ...p, plans: [...p.plans, pl], activePlanId: pl.id }));
  log("plan", "new", name);
}

export function duplicatePlan(id: string) {
  const src = get().project.plans.find((p) => p.id === id);
  if (!src) return;
  const copy: Plan = structuredClone({
    ...src,
    id: uid(),
    name: `${src.name} (copy)`,
  });
  changePlans((p) => ({
    ...p,
    plans: [...p.plans, copy],
    activePlanId: copy.id,
  }));
}

export async function deletePlan(id: string) {
  if (refuseReadOnly()) return;
  const file = get().planFiles[id];
  try {
    if (file) await deletePlanFile(file);
  } catch (error) {
    notifications.show({
      color: "red",
      title: "Couldn't delete the plan",
      message: errorMessage(error),
    });
    return;
  }
  const { [id]: _deleted, ...planFiles } = get().planFiles;
  void _deleted;
  set({ planFiles, unsaved: get().unsaved.filter((x) => x !== id) });
  changePlans((p) => {
    const plans = p.plans.filter((x) => x.id !== id);
    if (!plans.length) plans.push(emptyPlan("Plan 1"));
    return {
      ...p,
      plans,
      activePlanId: p.activePlanId === id ? plans[0].id : p.activePlanId,
    };
  });
}

export function renamePlan(
  id: string,
  patch: Partial<Pick<Plan, "name" | "notes">>,
) {
  setProject(
    (p) => ({
      ...p,
      plans: p.plans.map((x) => (x.id === id ? { ...x, ...patch } : x)),
    }),
    false,
  );
}
