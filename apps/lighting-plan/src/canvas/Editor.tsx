// The editor for one plan: the canvas, its tools, undo, saving and the PDF.
import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import {
  ActionIcon,
  Box,
  Button,
  type ButtonProps,
  Divider,
  FileButton,
  Group,
  Menu,
  Modal,
  NumberInput,
  Popover,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowLeft,
  IconChevronDown,
  IconArrowsHorizontal,
  IconBulb,
  IconCircle,
  IconFileTypePdf,
  IconHandStop,
  IconHelp,
  IconLine,
  IconMaximize,
  IconPackages,
  IconIcons,
  IconPhoto,
  IconArrowsMaximize,
  IconPlus,
  IconPointer,
  IconRectangle,
  IconSettings,
  IconLayoutSidebarRight,
  IconRulerMeasure,
  IconTable,
  IconTypography,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";
import { AdamRMSError, adamrms, errorMessage } from "../bridge";
import {
  savePicture,
  loadPlan,
  PlanInvalidError,
  savePlan,
  type LoadedPlan,
  type PlanFile,
} from "../data";
import {
  backdropSchema,
  noteSchema,
  uid,
  type PlanDocument,
  type Point,
} from "../model";
import { EquipmentPanel, useFaults } from "../adamrms";
import {
  BUTTON_TIPS,
  CanvasHint,
  Help,
  Tip,
  TOOL_TIPS,
  useHelp,
} from "../help";
import { Paperwork } from "../paperwork/Paperwork";
import { readLayouts, type ReportLayout } from "../paperwork/reports";
import {
  SYMBOL_LIBRARY,
  fixtureTypeFromLibrary,
  searchLibrary,
} from "../symbols";
import {
  OWN_PREFIX,
  OwnSymbols,
  draftSymbol,
  drawableShapes,
  fixtureTypeFromOwn,
  loadOwnSymbols,
  searchOwnSymbols,
  symbolFromShapes,
  type OwnSymbol,
  type StoredSymbol,
  type SymbolDraft,
} from "../ownSymbols";
import { Canvas, type Tool } from "./Canvas";
import {
  copyItems,
  deleteItems,
  editableIds,
  moveItems,
  pasteClip,
  rotateItems,
  type Clip,
} from "./edit";
import { commit, redo, startHistory, undo, type History } from "./history";
import { Inspector } from "./Inspector";
import { distance } from "./geometry";
import { sheet, type Layout } from "./layout";
import { FIT_PAPER, allSheets, planPdf, tiledPdf, download } from "./pdf";
import { tiling } from "./tiles";
import { fitSheet, outsideBorder } from "./fit";
import { pdfPagePicture } from "./pdfPicture";
import { ShareButton } from "../share/ShareButton";

const TOOLS: {
  tool: Tool;
  label: string;
  key: string;
  icon: typeof IconLine;
}[] = [
  { tool: "select", label: "Select", key: "V", icon: IconPointer },
  { tool: "pan", label: "Move the view", key: "H", icon: IconHandStop },
  {
    tool: "position",
    label: "Add position",
    key: "B",
    icon: IconArrowsHorizontal,
  },
  { tool: "fixture", label: "Add fixture", key: "F", icon: IconBulb },
  { tool: "line", label: "Draw line", key: "L", icon: IconLine },
  { tool: "rectangle", label: "Draw rectangle", key: "R", icon: IconRectangle },
  { tool: "ellipse", label: "Draw ellipse", key: "E", icon: IconCircle },
  { tool: "note", label: "Add note", key: "T", icon: IconTypography },
  {
    tool: "dimension",
    label: "Add dimension",
    key: "D",
    icon: IconRulerMeasure,
  },
];

/** Sheets by their short and long sides, in millimetres. */
const PAPER: Record<string, [number, number]> = {
  A0: [841, 1189],
  A1: [594, 841],
  A2: [420, 594],
  A3: [297, 420],
  A4: [210, 297],
};

/** Put before a library fixture's key in the fixture picker, to tell it from a plan's type. */
const LIBRARY = "library:";

/** The App's own value that holds the organisation's custom report layouts. */
const LAYOUTS_KEY = "report-layouts";

/** A file's bytes as a `data:` address, which the drawing and the PDF can both show. */
const dataAddress = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const pictureSize = (address: string) =>
  new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () =>
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("The file isn't a picture."));
    image.src = address;
  });

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/** The one notice shown while the plan can't be saved. */
const SAVE_FAILED = "plan-save-failed";

/**
 * A toolbar button with a word beside its icon, or the icon alone where the toolbar is short of
 * room, such as in a tab on a laptop. Its name stays the same for screen readers either way.
 */
const BarButton = forwardRef<
  HTMLButtonElement,
  Omit<ButtonProps, "leftSection"> &
    Omit<ComponentPropsWithoutRef<"button">, "color" | "style"> & {
      icon: ReactNode;
      label: string;
      compact: boolean;
    }
>(function BarButton({ icon, label, compact, ...props }, ref) {
  return compact ? (
    <Button ref={ref} px={9} aria-label={label} {...props}>
      {icon}
    </Button>
  ) : (
    <Button ref={ref} leftSection={icon} {...props}>
      {label}
    </Button>
  );
});

export function Editor({
  loaded,
  readOnly,
  onSaved,
  onLeaving,
  onClose,
}: {
  loaded: LoadedPlan;
  readOnly: boolean;
  /** Called with the plan as it's now saved, each time it's saved. */
  onSaved: (current: LoadedPlan) => void;
  /** Called as the editor goes away, with the last save, which may still be on its way. */
  onLeaving: (lastSave: Promise<void>) => void;
  /** Called when the member goes back to the list. */
  onClose: () => void;
}) {
  const [history, setHistory] = useState<History<PlanDocument>>(() =>
    startHistory(loaded.plan),
  );
  const stored = history.present;
  /** The further sheet being worked on, or null for the first. */
  const [sheetId, setSheetId] = useState<string | null>(null);
  const sheetIndex = stored.sheets.findIndex((s) => s.id === sheetId);
  // Everything below sees the plan with the sheet in hand as its page, so a further sheet is
  // drawn, set up and printed just as the first is. `change` puts its page back where it lives.
  const plan = useMemo(
    () =>
      sheetIndex < 0
        ? stored
        : { ...stored, page: stored.sheets[sheetIndex].page },
    [stored, sheetIndex],
  );
  const sheetRef = useRef(sheetId);
  sheetRef.current = sheetId;
  const [selection, setSelection] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool>("select");
  const [layout, setLayout] = useState<Layout>(loaded.plan.page.layout);
  const [typeId, setTypeId] = useState<string | null>(
    loaded.plan.fixtureTypes[0]?.id ?? null,
  );
  const [layerId, setLayerId] = useState(
    loaded.plan.layers[loaded.plan.layers.length - 1].id,
  );
  const [gridMm, setGridMm] = useState(100);
  const [fitKey, setFitKey] = useState(0);
  const [note, setNote] = useState<{
    id?: string;
    at: Point;
    text: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [saveState, setSaveState] = useState<
    "saved" | "saving" | "unsaved" | "stopped"
  >("saved");
  /** Backdrop pictures as `data:` addresses, by file. */
  const [images, setImages] = useState<Record<string, string>>({});
  /** A backdrop being scaled: the two points picked on it, once they have been. */
  const [scaling, setScaling] = useState<{
    id: string;
    from?: Point;
    to?: Point;
    lengthMm: number | string;
  } | null>(null);
  const [paperwork, setPaperwork] = useState(false);
  const [revealKey, setRevealKey] = useState(0);
  // The details panel starts closed where the frame is narrow.
  const [details, setDetails] = useState(() => window.innerWidth >= 900);
  /** Short of room across, as in a tab on a laptop: the toolbar's buttons lose their words. */
  const [compact, setCompact] = useState(() => window.innerWidth < 1000);
  useEffect(() => {
    const measure = () => setCompact(window.innerWidth < 1000);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const [equipment, setEquipment] = useState(false);
  const help = useHelp();
  const faults = useFaults(plan);
  const zoom = useRef<((factor: number) => void) | null>(null);
  const clip = useRef<Clip | null>(null);

  const changeStored = useCallback(
    (next: PlanDocument) => setHistory((h) => commit(h, next)),
    [],
  );
  const change = useCallback(
    (next: PlanDocument) =>
      setHistory((h) => {
        const id = sheetRef.current;
        const first = h.present.page;
        return commit(
          h,
          h.present.sheets.some((sheet) => sheet.id === id)
            ? {
                ...next,
                page: first,
                sheets: next.sheets.map((sheet) =>
                  sheet.id === id ? { ...sheet, page: next.page } : sheet,
                ),
              }
            : next,
        );
      }),
    [],
  );
  const showSheet = (id: string | null) => {
    const page =
      stored.sheets.find((sheet) => sheet.id === id)?.page ?? stored.page;
    setSheetId(id);
    setLayout(page.layout);
    setFitKey((n) => n + 1);
  };
  const addSheet = () => {
    const sheet = {
      id: uid(),
      name: `Sheet ${stored.sheets.length + 2}`,
      page: plan.page,
    };
    changeStored({ ...stored, sheets: [...stored.sheets, sheet] });
    setSheetId(sheet.id);
  };
  const sheetCount = stored.sheets.length + 1;

  // --- Saving ---

  const file = useRef<PlanFile | null>(loaded.file);
  const saved = useRef<PlanDocument>(loaded.plan);
  const latest = useRef(stored);
  latest.current = stored;
  /** The save on its way, if there is one. */
  const saving = useRef<Promise<void> | null>(null);
  /** True while the member is choosing between their plan and one saved somewhere else. */
  const stopped = useRef(false);
  /** A plan that was refused as it can't be saved, so it isn't tried again until it changes. */
  const refused = useRef<PlanDocument | null>(null);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const onLeavingRef = useRef(onLeaving);
  onLeavingRef.current = onLeaving;

  /** Set when a save was refused because the plan was changed somewhere else. */
  const [conflict, setConflict] = useState(false);
  const [settling, setSettling] = useState(false);
  /** Set when a save found the plan's file gone, because someone deleted the plan. */
  const [deleted, setDeleted] = useState(false);

  /** Saves whatever isn't saved yet. Resolves once nothing is being written. */
  const save = useCallback((): Promise<void> => {
    if (saving.current) return saving.current;
    if (stopped.current || readOnly) return Promise.resolve();
    clearTimeout(retry.current);
    const run = async () => {
      try {
        // Whatever changed while a save was on its way goes in the next one.
        while (saved.current !== latest.current) {
          const writing = latest.current;
          if (writing === refused.current) return;
          setSaveState("saving");
          const written = await savePlan(writing, file.current);
          file.current = written;
          saved.current = writing;
          onSavedRef.current({ plan: writing, file: written });
        }
        refused.current = null;
        setSaveState("saved");
        notifications.hide(SAVE_FAILED);
        void adamrms().ui.unsaved(false);
      } catch (error) {
        setSaveState("stopped");
        // Changed somewhere else: nothing is written or thrown away until the member chooses.
        if (error instanceof AdamRMSError && error.code === "CONFLICT") {
          stopped.current = true;
          setConflict(true);
          return;
        }
        // Deleted somewhere else: the member chooses whether to keep what they have as a new plan.
        if (
          error instanceof AdamRMSError &&
          error.code === "NOT_FOUND" &&
          file.current
        ) {
          stopped.current = true;
          setDeleted(true);
          return;
        }
        const invalid = error instanceof PlanInvalidError;
        // A plan that can't be saved waits for a change. Anything else is tried again shortly.
        if (invalid) refused.current = latest.current;
        else retry.current = setTimeout(() => void saveRef.current(), 15_000);
        const message = invalid
          ? `Couldn't save the plan. ${errorMessage(error)}`
          : `Couldn't save the plan. ${errorMessage(error)} Your changes are kept here while this stays open, and saving is tried again every few seconds.`;
        notifications.hide(SAVE_FAILED);
        notifications.show({
          id: SAVE_FAILED,
          color: "red",
          autoClose: false,
          message,
        });
      }
    };
    saving.current = run().finally(() => {
      saving.current = null;
    });
    return saving.current;
  }, [readOnly]);
  const saveRef = useRef(save);
  saveRef.current = save;

  /** Ends a conflict by keeping the member's plan (`mine`) or loading the saved one. */
  const settle = async (mine: boolean) => {
    setSettling(true);
    try {
      const theirs = file.current && (await loadPlan(file.current.fileUuid));
      if (!theirs) throw new Error("The saved file is no longer a plan.");
      file.current = theirs.file;
      if (!mine) {
        // Theirs becomes the newest step, so Undo brings the member's own plan back.
        saved.current = theirs.plan;
        setHistory((h) => commit(h, theirs.plan));
        onSavedRef.current(theirs);
      }
      stopped.current = false;
      setConflict(false);
      if (mine) void save();
      else setSaveState("saved");
    } catch (error) {
      notifications.show({
        color: "red",
        message: `Couldn't read the saved plan. ${errorMessage(error)}`,
      });
    } finally {
      setSettling(false);
    }
  };

  useEffect(() => {
    if (readOnly || stopped.current) return;
    if (stored === saved.current) {
      // Back at what's saved, such as after an undo: nothing is waiting any more.
      if (!saving.current) {
        setSaveState("saved");
        notifications.hide(SAVE_FAILED);
        void adamrms().ui.unsaved(false);
      }
      return;
    }
    setSaveState("unsaved");
    void adamrms().ui.unsaved(true);
    const timer = setTimeout(() => void save(), 1200);
    return () => clearTimeout(timer);
  }, [stored, save, readOnly]);

  // Going Back closes the editor without the Plans button, so whatever is waiting is saved then.
  useEffect(
    () => () => {
      clearTimeout(retry.current);
      onLeavingRef.current(saveRef.current());
    },
    [],
  );

  /** Set when the member asked to close a plan that couldn't be saved. */
  const [closing, setClosing] = useState(false);
  const close = async () => {
    await save();
    // A change made while that save was on its way.
    if (saved.current !== latest.current) await save();
    if (saved.current !== latest.current && !readOnly) setClosing(true);
    else onClose();
  };

  // --- Things the keyboard and the toolbar both do ---

  const editable = useMemo(() => editableIds(plan), [plan]);
  const chosen = selection.filter((id) => editable.has(id));

  const remove = () => {
    if (!chosen.length) return;
    change(deleteItems(plan, chosen));
    setSelection([]);
  };
  const paste = (from: Clip | null, by: Point) => {
    if (!from) return;
    const pasted = pasteClip(plan, from, by, layout);
    change(pasted.plan);
    setSelection(pasted.ids);
  };
  const step = gridMm || 10;

  /** Makes a fixture type from the library the one to place, adding it to the plan if it's new. */
  const chooseFromLibrary = (key: string) => {
    const existing = plan.fixtureTypes.find((type) => type.symbol.key === key);
    if (existing) return setTypeId(existing.id);
    const fixture = SYMBOL_LIBRARY.find((f) => f.key === key);
    if (!fixture) return;
    const type = fixtureTypeFromLibrary(fixture, uid());
    change({ ...plan, fixtureTypes: [...plan.fixtureTypes, type] });
    setTypeId(type.id);
  };

  /**
   * Makes one of the organisation's own symbols the one to place. A plan that already has it
   * takes its drawing as it is now, so a change to the symbol reaches the plan when it's chosen.
   */
  const chooseOwn = (symbol: OwnSymbol) => {
    const key = OWN_PREFIX + symbol.id;
    const existing = plan.fixtureTypes.find((type) => type.symbol.key === key);
    const fresh = fixtureTypeFromOwn(symbol, existing?.id ?? uid());
    if (!existing)
      change({ ...plan, fixtureTypes: [...plan.fixtureTypes, fresh] });
    else if (
      existing.symbol.path !== fresh.symbol.path ||
      existing.symbol.detailPath !== fresh.symbol.detailPath
    )
      change({
        ...plan,
        fixtureTypes: plan.fixtureTypes.map((type) =>
          type === existing ? { ...type, symbol: fresh.symbol } : type,
        ),
      });
    setTypeId(fresh.id);
    setTool("fixture");
  };

  /** Starts a symbol from the shapes that are selected, for the member to name and size. */
  const saveAsSymbol = () => {
    try {
      const paths = symbolFromShapes(
        plan.shapes.filter((shape) => chosen.includes(shape.id)),
      );
      setSymbolsOpen({ starting: draftSymbol(paths) });
    } catch (error) {
      notifications.show({ color: "red", message: errorMessage(error) });
    }
  };

  const pickTool = (next: Tool) => {
    if (next === "fixture" && !plan.fixtureTypes.some((t) => t.id === typeId)) {
      // Nothing chosen yet: start with one of the plan's types, or the library's first.
      if (plan.fixtureTypes.length) setTypeId(plan.fixtureTypes[0].id);
      else chooseFromLibrary(SYMBOL_LIBRARY[0].key);
    }
    setTool(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || note || scaling?.from) return;
      const command = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const done = () => e.preventDefault();
      if (command && key === "z") {
        setHistory(e.shiftKey ? redo : undo);
        return done();
      }
      if (command && key === "y") {
        setHistory(redo);
        return done();
      }
      if (command && key === "a") {
        setSelection([...editable]);
        return done();
      }
      if (key === "escape") {
        setSelection([]);
        setTool("select");
        setScaling(null);
        return;
      }
      if (readOnly) {
        if (key === "v") setTool("select");
        if (key === "h") setTool("pan");
        return;
      }
      if (command && key === "c") {
        clip.current = copyItems(plan, chosen);
        return done();
      }
      if (command && key === "x") {
        clip.current = copyItems(plan, chosen);
        remove();
        return done();
      }
      if (command && key === "v") {
        paste(clip.current, { x: step * 5, y: -step * 5 });
        return done();
      }
      if (command && key === "d") {
        paste(copyItems(plan, chosen), { x: step * 5, y: -step * 5 });
        return done();
      }
      if (command) return;
      if (key === "delete" || key === "backspace") {
        remove();
        return done();
      }
      const arrows: Record<string, Point> = {
        arrowleft: { x: -1, y: 0 },
        arrowright: { x: 1, y: 0 },
        arrowup: { x: 0, y: 1 },
        arrowdown: { x: 0, y: -1 },
      };
      if (arrows[key] && chosen.length) {
        const by = e.shiftKey ? step * 10 : step;
        change(
          moveItems(
            plan,
            chosen,
            { x: arrows[key].x * by, y: arrows[key].y * by },
            layout,
            60,
          ),
        );
        return done();
      }
      if ((key === "[" || key === "]") && chosen.length) {
        const by = (e.shiftKey ? 1 : 15) * (key === "[" ? 1 : -1);
        change(rotateItems(plan, chosen, by, layout));
        return done();
      }
      const picked = TOOLS.find((t) => t.key.toLowerCase() === key);
      if (picked) pickTool(picked.tool);
    };
    // Capturing, so Escape still clears the selection while a tooltip is open.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  // --- The fixture picker, paperwork and equipment ---

  const appStorage = adamrms().context.storage.app;
  const [ownSymbols, setOwnSymbols] = useState<StoredSymbol[]>([]);
  /** Whether the organisation's symbols are open, and a symbol just drawn to save there. */
  const [symbolsOpen, setSymbolsOpen] = useState<{
    starting: SymbolDraft | null;
  } | null>(null);
  useEffect(() => {
    if (appStorage === "none") return;
    loadOwnSymbols().then(setOwnSymbols, () => undefined);
  }, [appStorage]);

  const typeChoices = useMemo(() => {
    const onPlan = new Set(plan.fixtureTypes.map((type) => type.symbol.key));
    return [
      {
        group: "On this plan",
        items: plan.fixtureTypes.map((type) => ({
          value: type.id,
          label: type.name,
        })),
      },
      {
        group: "Your symbols",
        items: ownSymbols
          .filter(({ symbol }) => !onPlan.has(OWN_PREFIX + symbol.id))
          .map(({ symbol }) => ({
            value: OWN_PREFIX + symbol.id,
            label:
              symbol.manufacturer &&
              !symbol.name.startsWith(symbol.manufacturer)
                ? `${symbol.manufacturer} ${symbol.name}`
                : symbol.name,
          })),
      },
      {
        group: "Library",
        items: SYMBOL_LIBRARY.filter(
          (f) => f.category !== "accessory" && !onPlan.has(f.key),
        ).map((f) => ({
          value: LIBRARY + f.key,
          label:
            f.manufacturer && !f.name.startsWith(f.manufacturer)
              ? `${f.manufacturer} ${f.name}`
              : f.name,
        })),
      },
    ];
  }, [plan.fixtureTypes, ownSymbols]);

  // The library is searched by its own names and nicknames, best match first.
  const searchTypes = (search: string) => {
    const text = search.trim().toLowerCase();
    if (!text) return typeChoices;
    const found = searchLibrary(text, 50).map((f) => LIBRARY + f.key);
    const [onPlan, own, library] = typeChoices;
    const ownFound = searchOwnSymbols(
      ownSymbols.map((stored) => stored.symbol),
      text,
    ).map((symbol) => OWN_PREFIX + symbol.id);
    // A type on the plan that came from one of the organisation's symbols is found by that
    // symbol's other names too.
    const ownOnPlan = new Set(
      plan.fixtureTypes
        .filter((type) => ownFound.includes(type.symbol.key ?? ""))
        .map((type) => type.id),
    );
    return [
      {
        ...onPlan,
        items: onPlan.items.filter(
          (item) =>
            item.label.toLowerCase().includes(text) ||
            ownOnPlan.has(item.value),
        ),
      },
      {
        ...own,
        items: ownFound.flatMap(
          (value) => own.items.find((item) => item.value === value) ?? [],
        ),
      },
      {
        ...library,
        items: found.flatMap(
          (value) => library.items.find((item) => item.value === value) ?? [],
        ),
      },
    ].filter((group) => group.items.length);
  };

  const fixtureIds = useMemo(
    () => new Set(plan.fixtures.map((f) => f.id)),
    [plan.fixtures],
  );
  const selectedFixtures = useMemo(
    () => selection.filter((id) => fixtureIds.has(id)),
    [selection, fixtureIds],
  );

  const [layouts, setLayouts] = useState<ReportLayout[]>([]);
  const layoutsVersion = useRef<number | null>(null);
  useEffect(() => {
    if (appStorage === "none") return;
    adamrms()
      .storage.app.get(LAYOUTS_KEY)
      .then(
        (stored) => {
          layoutsVersion.current = stored.version;
          setLayouts(readLayouts(stored.value));
        },
        () => undefined,
      );
  }, [appStorage]);
  const saveLayouts = async (next: ReportLayout[]) => {
    const before = layouts;
    setLayouts(next);
    try {
      const { version } = await adamrms().storage.app.put(LAYOUTS_KEY, next, {
        ifVersion: layoutsVersion.current,
      });
      layoutsVersion.current = version;
    } catch (error) {
      setLayouts(before);
      notifications.show({
        color: "red",
        message:
          error instanceof AdamRMSError && error.code === "CONFLICT"
            ? "Someone else changed the custom reports. Reload the page, then try again."
            : `Couldn't save the custom report. ${errorMessage(error)}`,
      });
    }
  };

  // --- Backdrops ---

  const logo = plan.page.titleBlock.logoFileUuid;
  const pictures = [
    ...plan.backdrops.map((b) => b.file),
    ...(logo ? [{ on: "project" as const, fileUuid: logo }] : []),
  ];
  const wanted = pictures.map((f) => `${f.on}:${f.fileUuid}`).join(",");
  const latestPictures = useRef(pictures);
  latestPictures.current = pictures;
  useEffect(() => {
    let stale = false;
    for (const file of latestPictures.current) {
      if (images[file.fileUuid]) continue;
      adamrms()
        .files.get(file.fileUuid, file.on === "venue" ? { on: "venue" } : {})
        .then(async ({ file: meta, data }) => {
          const address = await dataAddress(
            new Blob([data], { type: meta.mimeType ?? "image/png" }),
          );
          if (!stale)
            setImages((all) => ({ ...all, [file.fileUuid]: address }));
        })
        // A picture that's gone leaves its outline on the plan.
        .catch(() => undefined);
    }
    return () => {
      stale = true;
    };
    // `wanted` says which pictures the plan has; `images` only grows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  const addLogo = async (picture: File | null) => {
    if (!picture) return;
    try {
      const address = await dataAddress(picture);
      const type = picture.type.replace("image/", "").replace("jpeg", "jpg");
      const fileUuid = await savePicture(
        picture.name.replace(/\.[^.]+$/, ""),
        type,
        address.slice(address.indexOf(",") + 1),
      );
      setImages((all) => ({ ...all, [fileUuid]: address }));
      change({
        ...plan,
        page: {
          ...page,
          titleBlock: { ...page.titleBlock, logoFileUuid: fileUuid },
        },
      });
    } catch (error) {
      notifications.show({
        color: "red",
        message: `Couldn't add the logo. ${errorMessage(error)}`,
      });
    }
  };
  const addBackdrop = async (picture: File | null) => {
    if (!picture) return;
    try {
      // A PDF's first page is drawn as a picture, and that picture is what's kept.
      const pdf = picture.type === "application/pdf";
      const address = pdf
        ? (await pdfPagePicture(await picture.arrayBuffer())).address
        : await dataAddress(picture);
      const size = await pictureSize(address);
      const type = pdf
        ? "png"
        : picture.type.replace("image/", "").replace("jpeg", "jpg");
      const fileUuid = await savePicture(
        picture.name.replace(/\.[^.]+$/, ""),
        type,
        address.slice(address.indexOf(",") + 1),
      );
      // It starts four fifths of the sheet wide, to be scaled from two points.
      const { centre, widthMm } = sheet(plan, layout);
      const backdrop = backdropSchema.parse({
        id: uid(),
        layerId: plan.layers[0].id,
        file: { on: "project", fileUuid },
        at: centre,
        widthMm: widthMm * 0.8,
        heightMm: (widthMm * 0.8 * size.height) / size.width,
      });
      setImages((all) => ({ ...all, [fileUuid]: address }));
      change({ ...plan, backdrops: [...plan.backdrops, backdrop] });
      setSelection([backdrop.id]);
      setTool("select");
    } catch (error) {
      notifications.show({
        color: "red",
        message: `Couldn't add the picture. ${errorMessage(error)}`,
      });
    }
  };

  /** Resizes a backdrop about the first point picked, so the two points are `lengthMm` apart. */
  const applyScale = () => {
    if (!scaling?.from || !scaling.to) return;
    const length = Number(scaling.lengthMm);
    const factor = length / distance(scaling.from, scaling.to);
    const { from } = scaling;
    if (!(factor > 0) || !Number.isFinite(factor)) return;
    change({
      ...plan,
      backdrops: plan.backdrops.map((b) =>
        b.id === scaling.id
          ? {
              ...b,
              widthMm: b.widthMm * factor,
              heightMm: b.heightMm * factor,
              at: {
                x: from.x + (b.at.x - from.x) * factor,
                y: from.y + (b.at.y - from.y) * factor,
              },
            }
          : b,
      ),
    });
    setScaling(null);
  };

  // --- Notes ---

  const saveNote = () => {
    if (!note) return;
    const text = note.text.trim();
    if (note.id)
      change({
        ...plan,
        notes: text
          ? plan.notes.map((n) => (n.id === note.id ? { ...n, text } : n))
          : plan.notes.filter((n) => n.id !== note.id),
      });
    else if (text) {
      const id = uid();
      change({
        ...plan,
        notes: [
          ...plan.notes,
          noteSchema.parse({ id, layerId, at: note.at, text }),
        ],
      });
      setSelection([id]);
    }
    setNote(null);
  };

  // --- The sheet ---

  const { page, info } = plan;
  const landscape = page.widthPaperMm >= page.heightPaperMm;
  const paper =
    Object.entries(PAPER).find(
      ([, [short, long]]) =>
        short === Math.min(page.widthPaperMm, page.heightPaperMm) &&
        long === Math.max(page.widthPaperMm, page.heightPaperMm),
    )?.[0] ?? null;
  const setPage = (patch: Partial<PlanDocument["page"]>) => {
    change({ ...plan, page: { ...page, ...patch } });
    setFitKey((n) => n + 1);
  };
  const setPaper = (name: string | null, wide: boolean) => {
    const [short, long] = name
      ? PAPER[name]
      : [
          Math.min(page.widthPaperMm, page.heightPaperMm),
          Math.max(page.widthPaperMm, page.heightPaperMm),
        ];
    setPage({
      widthPaperMm: wide ? long : short,
      heightPaperMm: wide ? short : long,
    });
  };
  const setInfo = (field: keyof PlanDocument["info"], value: string) =>
    change({ ...plan, info: { ...info, [field]: value } });

  const sheetNumber =
    sheetCount > 1 ? `${sheetIndex + 2} of ${sheetCount}` : undefined;
  const pagesOn = (paper: keyof typeof FIT_PAPER) =>
    tiling(plan.page.widthPaperMm, plan.page.heightPaperMm, FIT_PAPER[paper])
      .tiles.length;
  const exportPdf = async (
    fitTo?: keyof typeof FIT_PAPER,
    every = false,
    tiled = false,
  ) => {
    setExporting(true);
    try {
      const sheets = every
        ? allSheets(stored)
        : [{ plan, layout, number: sheetNumber }];
      download(
        tiled && fitTo
          ? await tiledPdf(sheets, fitTo, images)
          : await planPdf(sheets, images, fitTo),
        `${plan.name}${fitTo ? ` ${fitTo}` : ""}${tiled ? " pages" : ""}.pdf`,
        "application/pdf",
      );
    } catch (error) {
      notifications.show({
        color: "red",
        message: `Couldn't make the PDF. ${errorMessage(error)}`,
      });
    } finally {
      setExporting(false);
    }
  };

  const zoomButtons = (
    <ActionIcon.Group style={{ flexShrink: 0 }}>
      <Tip {...BUTTON_TIPS.zoomOut}>
        <ActionIcon
          size="lg"
          variant="default"
          aria-label="Zoom out"
          onClick={() => zoom.current?.(1 / 1.4)}
        >
          <IconZoomOut size={18} />
        </ActionIcon>
      </Tip>
      <Tip {...BUTTON_TIPS.zoomIn}>
        <ActionIcon
          size="lg"
          variant="default"
          aria-label="Zoom in"
          onClick={() => zoom.current?.(1.4)}
        >
          <IconZoomIn size={18} />
        </ActionIcon>
      </Tip>
      <Tip {...BUTTON_TIPS.fit}>
        <ActionIcon
          size="lg"
          variant="default"
          aria-label="Fit the sheet"
          onClick={() => setFitKey((n) => n + 1)}
        >
          <IconMaximize size={18} />
        </ActionIcon>
      </Tip>
    </ActionIcon.Group>
  );

  return (
    <Box
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Group gap={compact ? 6 : "xs"} p="xs" style={{ flexShrink: 0 }}>
        <Tip {...BUTTON_TIPS.back}>
          <BarButton
            compact={compact}
            variant="subtle"
            icon={<IconArrowLeft size={16} />}
            label="Lighting plans"
            onClick={close}
            style={{ flexShrink: 0 }}
          />
        </Tip>
        <Divider orientation="vertical" />
        <ActionIcon.Group style={{ flexShrink: 0 }}>
          {TOOLS.filter(
            ({ tool: t }) => !readOnly || t === "select" || t === "pan",
          ).map(({ tool: t, label, key, icon: Icon }) => (
            <Tip key={t} label={label} keys={[key]} help={TOOL_TIPS[t]}>
              <ActionIcon
                size="lg"
                variant={tool === t ? "filled" : "default"}
                aria-label={label}
                aria-pressed={tool === t}
                onClick={() => pickTool(t)}
              >
                <Icon size={18} />
              </ActionIcon>
            </Tip>
          ))}
        </ActionIcon.Group>
        {!readOnly && (
          <FileButton
            accept="image/png,image/jpeg,image/webp,application/pdf"
            onChange={addBackdrop}
          >
            {(props) => (
              <Tip {...BUTTON_TIPS.backdrop}>
                <ActionIcon
                  size="lg"
                  variant="default"
                  aria-label="Add backdrop"
                  style={{ flexShrink: 0 }}
                  {...props}
                >
                  <IconPhoto size={18} />
                </ActionIcon>
              </Tip>
            )}
          </FileButton>
        )}
        {!readOnly && (
          <Tip {...BUTTON_TIPS.fixtureType} wrap>
            <Select
              aria-label="Fixture type"
              placeholder="Fixture to place"
              w={compact ? 170 : 260}
              style={{ flexShrink: 0 }}
              allowDeselect={false}
              searchable
              data={typeChoices}
              filter={({ search }) => searchTypes(search)}
              value={typeId}
              onChange={(value) => {
                const own = ownSymbols.find(
                  ({ symbol }) => OWN_PREFIX + symbol.id === value,
                );
                if (own) return chooseOwn(own.symbol);
                if (value?.startsWith(LIBRARY))
                  chooseFromLibrary(value.slice(LIBRARY.length));
                else setTypeId(value);
                setTool("fixture");
              }}
            />
          </Tip>
        )}
        {!readOnly && (
          <Tip {...BUTTON_TIPS.layer} wrap>
            <Select
              aria-label="Layer for new things"
              w={compact ? 96 : 130}
              style={{ flexShrink: 0 }}
              allowDeselect={false}
              data={plan.layers.map((layer) => ({
                value: layer.id,
                label: layer.name,
              }))}
              value={layerId}
              onChange={(value) => value && setLayerId(value)}
            />
          </Tip>
        )}
        <Tip {...BUTTON_TIPS.layout} wrap>
          <SegmentedControl
            size={compact ? "xs" : "sm"}
            style={{ flexShrink: 0 }}
            value={layout}
            onChange={(value) => {
              setLayout(value as Layout);
              setSelection([]);
            }}
            data={[
              { value: "scaled", label: "To scale" },
              { value: "schematic", label: "Schematic" },
            ]}
          />
        </Tip>
        {!readOnly && (
          <ActionIcon.Group style={{ flexShrink: 0 }}>
            <Tip {...BUTTON_TIPS.undo}>
              <ActionIcon
                size="lg"
                variant="default"
                aria-label="Undo"
                disabled={!history.past.length}
                onClick={() => setHistory(undo)}
              >
                <IconArrowBackUp size={18} />
              </ActionIcon>
            </Tip>
            <Tip {...BUTTON_TIPS.redo}>
              <ActionIcon
                size="lg"
                variant="default"
                aria-label="Redo"
                disabled={!history.future.length}
                onClick={() => setHistory(redo)}
              >
                <IconArrowForwardUp size={18} />
              </ActionIcon>
            </Tip>
          </ActionIcon.Group>
        )}
        {!compact && zoomButtons}
        <Box style={{ flex: 1 }} />
        {!readOnly && (
          <Tip {...BUTTON_TIPS.saveState}>
            <Text
              size="sm"
              c={saveState === "stopped" ? "red" : "dimmed"}
              style={{ flexShrink: 0 }}
            >
              {saveState === "saved"
                ? "Saved"
                : saveState === "stopped"
                  ? "Not saved"
                  : "Saving…"}
            </Text>
          </Tip>
        )}
        {!readOnly && (
          <Popover position="bottom-end" withArrow trapFocus>
            <Popover.Target>
              {/* The popover's click and ref go on this box: the tooltip wouldn't pass them on. */}
              <Box style={{ display: "inline-flex", flexShrink: 0 }}>
                <Tip {...BUTTON_TIPS.sheet}>
                  <BarButton
                    compact={compact}
                    variant="default"
                    icon={<IconSettings size={16} />}
                    label="Sheet"
                  />
                </Tip>
              </Box>
            </Popover.Target>
            <Popover.Dropdown>
              <Stack gap="xs" w={280}>
                {sheetIndex >= 0 && (
                  <Group gap="xs" align="flex-end" wrap="nowrap">
                    <TextInput
                      label="Sheet name"
                      style={{ flex: 1 }}
                      value={stored.sheets[sheetIndex].name}
                      maxLength={100}
                      onChange={(e) => {
                        const name = e.currentTarget.value;
                        changeStored({
                          ...stored,
                          sheets: stored.sheets.map((sheet, i) =>
                            i === sheetIndex ? { ...sheet, name } : sheet,
                          ),
                        });
                      }}
                    />
                    <Button
                      variant="default"
                      color="red"
                      onClick={() => {
                        changeStored({
                          ...stored,
                          sheets: stored.sheets.filter(
                            (_, i) => i !== sheetIndex,
                          ),
                        });
                        showSheet(null);
                      }}
                    >
                      Delete sheet
                    </Button>
                  </Group>
                )}
                <Group grow>
                  <Select
                    label="Paper"
                    placeholder="Custom"
                    data={Object.keys(PAPER)}
                    value={paper}
                    allowDeselect={false}
                    onChange={(name) => setPaper(name, landscape)}
                  />
                  <Select
                    label="Scale"
                    allowDeselect={false}
                    data={[10, 20, 25, 50, 75, 100, 200].map((n) => ({
                      value: String(n),
                      label: `1:${n}`,
                    }))}
                    value={String(page.scale)}
                    onChange={(value) =>
                      value && setPage({ scale: Number(value) })
                    }
                  />
                </Group>
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<IconArrowsMaximize size={14} />}
                  onClick={() => {
                    change(fitSheet(plan, layout));
                    setFitKey((n) => n + 1);
                  }}
                >
                  Fit the sheet to the drawing
                </Button>
                {outsideBorder(plan, layout) && (
                  <Text size="xs" c="orange">
                    Part of the drawing is outside the sheet's border. Fit the
                    sheet to the drawing, or choose larger paper or a smaller
                    scale.
                  </Text>
                )}
                <SegmentedControl
                  value={landscape ? "landscape" : "portrait"}
                  onChange={(value) => setPaper(paper, value === "landscape")}
                  data={[
                    { value: "landscape", label: "Landscape" },
                    { value: "portrait", label: "Portrait" },
                  ]}
                />
                <NumberInput
                  label="Grid"
                  description="Things snap to it. Hold Alt to place them freely."
                  suffix=" mm"
                  min={0}
                  step={50}
                  value={gridMm}
                  onChange={(value) => setGridMm(Number(value) || 0)}
                />
                <Select
                  label="Lengths shown in"
                  description="Type a length in either, such as 2.4m or 8' 6&quot;."
                  allowDeselect={false}
                  data={[
                    { value: "metric", label: "Millimetres" },
                    { value: "imperial", label: "Feet and inches" },
                  ]}
                  value={page.units}
                  onChange={(units) =>
                    units &&
                    change({
                      ...plan,
                      page: { ...page, units: units as typeof page.units },
                    })
                  }
                />
                <Switch
                  label="Fill fixtures with their colour"
                  description="From the gel number in each fixture's colour, such as L201 or R02. Turn it off to print in black and white."
                  checked={page.colourFill}
                  onChange={(e) =>
                    change({
                      ...plan,
                      page: { ...page, colourFill: e.currentTarget.checked },
                    })
                  }
                />
                <Divider label="Title block" labelPosition="left" />
                <Group grow>
                  <Switch
                    label="Title block"
                    checked={page.titleBlock.shown}
                    onChange={(e) =>
                      change({
                        ...plan,
                        page: {
                          ...page,
                          titleBlock: {
                            ...page.titleBlock,
                            shown: e.currentTarget.checked,
                          },
                        },
                      })
                    }
                  />
                  <Switch
                    label="Key"
                    checked={page.keyShown}
                    onChange={(e) =>
                      change({
                        ...plan,
                        page: { ...page, keyShown: e.currentTarget.checked },
                      })
                    }
                  />
                </Group>
                <Group gap="xs">
                  <FileButton onChange={addLogo} accept="image/png,image/jpeg">
                    {(props) => (
                      <Button {...props} variant="default" size="xs">
                        {page.titleBlock.logoFileUuid
                          ? "Change logo"
                          : "Add logo"}
                      </Button>
                    )}
                  </FileButton>
                  {page.titleBlock.logoFileUuid && (
                    <Button
                      variant="default"
                      size="xs"
                      onClick={() =>
                        change({
                          ...plan,
                          page: {
                            ...page,
                            titleBlock: {
                              ...page.titleBlock,
                              logoFileUuid: null,
                            },
                          },
                        })
                      }
                    >
                      Remove logo
                    </Button>
                  )}
                </Group>
                <Select
                  label="Corner"
                  allowDeselect={false}
                  data={[
                    { value: "bottom-right", label: "Bottom right" },
                    { value: "bottom-left", label: "Bottom left" },
                    { value: "top-right", label: "Top right" },
                    { value: "top-left", label: "Top left" },
                  ]}
                  value={page.titleBlock.corner}
                  onChange={(corner) =>
                    corner &&
                    change({
                      ...plan,
                      page: {
                        ...page,
                        titleBlock: {
                          ...page.titleBlock,
                          corner: corner as typeof page.titleBlock.corner,
                        },
                      },
                    })
                  }
                />
                <TextInput
                  label="Show"
                  value={info.show}
                  maxLength={200}
                  onChange={(e) => setInfo("show", e.currentTarget.value)}
                />
                <TextInput
                  label="Drawing title"
                  placeholder="Such as Lighting plan"
                  value={info.title}
                  maxLength={200}
                  onChange={(e) => setInfo("title", e.currentTarget.value)}
                />
                <TextInput
                  label="Venue"
                  value={info.venue}
                  maxLength={200}
                  onChange={(e) => setInfo("venue", e.currentTarget.value)}
                />
                <TextInput
                  label="Designer"
                  value={info.designer}
                  maxLength={200}
                  onChange={(e) => setInfo("designer", e.currentTarget.value)}
                />
                <Group grow>
                  <TextInput
                    label="Date"
                    value={info.date}
                    maxLength={40}
                    onChange={(e) => setInfo("date", e.currentTarget.value)}
                  />
                  <TextInput
                    label="Revision"
                    value={info.revision}
                    maxLength={100}
                    onChange={(e) => setInfo("revision", e.currentTarget.value)}
                  />
                </Group>
              </Stack>
            </Popover.Dropdown>
          </Popover>
        )}
        <Tip {...BUTTON_TIPS.details}>
          <BarButton
            compact={compact}
            variant={details ? "light" : "default"}
            icon={<IconLayoutSidebarRight size={16} />}
            label="Details"
            aria-pressed={details}
            onClick={() => setDetails((shown) => !shown)}
            style={{ flexShrink: 0 }}
          />
        </Tip>
        <Tip {...BUTTON_TIPS.paperwork}>
          <BarButton
            compact={compact}
            variant={paperwork ? "light" : "default"}
            icon={<IconTable size={16} />}
            label="Paperwork"
            aria-pressed={paperwork}
            onClick={() => setPaperwork((shown) => !shown)}
            style={{ flexShrink: 0 }}
          />
        </Tip>
        <Tip {...BUTTON_TIPS.equipment}>
          <BarButton
            compact={compact}
            variant="default"
            icon={<IconPackages size={16} />}
            label="Equipment"
            onClick={() => setEquipment(true)}
            style={{ flexShrink: 0 }}
          />
        </Tip>
        {appStorage !== "none" && (
          <Tip {...BUTTON_TIPS.symbols}>
            <BarButton
              compact={compact}
              variant="default"
              icon={<IconIcons size={16} />}
              label="Symbols"
              onClick={() => setSymbolsOpen({ starting: null })}
              style={{ flexShrink: 0 }}
            />
          </Tip>
        )}
        <Button.Group style={{ flexShrink: 0 }}>
          <Tip {...BUTTON_TIPS.pdf}>
            <BarButton
              compact={compact}
              variant="default"
              icon={<IconFileTypePdf size={16} />}
              label="Export PDF"
              loading={exporting}
              onClick={() => exportPdf()}
            />
          </Tip>
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <Button
                variant="default"
                px={8}
                aria-label="More ways to export"
                disabled={exporting}
              >
                <IconChevronDown size={16} />
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {sheetCount > 1 && (
                <Menu.Item onClick={() => exportPdf(undefined, true)}>
                  Export all {sheetCount} sheets
                </Menu.Item>
              )}
              <Menu.Label>At scale, across pages to tape together</Menu.Label>
              <Menu.Item onClick={() => exportPdf("A4", false, true)}>
                Export across {pagesOn("A4")} A4 pages
              </Menu.Item>
              <Menu.Item onClick={() => exportPdf("A3", false, true)}>
                Export across {pagesOn("A3")} A3 pages
              </Menu.Item>
              <Menu.Label>Not at scale, for a desk printer</Menu.Label>
              <Menu.Item onClick={() => exportPdf("A4")}>
                Export fitted to A4
              </Menu.Item>
              <Menu.Item onClick={() => exportPdf("A3")}>
                Export fitted to A3
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Button.Group>
        <ShareButton plan={stored} />
        <Tip {...BUTTON_TIPS.help}>
          <ActionIcon
            size="lg"
            variant={help.opened ? "light" : "default"}
            aria-label="Help"
            aria-pressed={help.opened}
            onClick={help.opened ? help.close : help.open}
            style={{ flexShrink: 0 }}
          >
            <IconHelp size={18} />
          </ActionIcon>
        </Tip>
      </Group>
      <Box style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <Box style={{ position: "relative", flex: 1, minWidth: 0 }}>
          {(sheetCount > 1 || !readOnly) && (
            <Group
              gap={4}
              style={{ position: "absolute", left: 8, bottom: 8, zIndex: 2 }}
            >
              {[null, ...stored.sheets.map((sheet) => sheet.id)].map(
                (id, index) => (
                  <Button
                    key={id ?? "first"}
                    size="compact-xs"
                    variant={
                      id === (sheetIndex < 0 ? null : sheetId)
                        ? "filled"
                        : "default"
                    }
                    onClick={() => showSheet(id)}
                  >
                    {index === 0
                      ? sheetCount > 1
                        ? "Sheet 1"
                        : "1 sheet"
                      : stored.sheets[index - 1].name || `Sheet ${index + 1}`}
                  </Button>
                ),
              )}
              {!readOnly && stored.sheets.length < 20 && (
                <Button
                  size="compact-xs"
                  variant="default"
                  leftSection={<IconPlus size={12} />}
                  onClick={addSheet}
                >
                  New sheet
                </Button>
              )}
            </Group>
          )}
          {compact && (
            <Box
              style={{ position: "absolute", right: 8, bottom: 8, zIndex: 2 }}
            >
              {zoomButtons}
            </Box>
          )}
          <Canvas
            plan={plan}
            layout={layout}
            tool={tool}
            typeId={typeId}
            layerId={layerId}
            gridMm={gridMm}
            selection={selection}
            onSelect={setSelection}
            onChange={change}
            onNote={(at) => setNote({ at, text: "" })}
            onEditNote={(id) => {
              const existing = plan.notes.find((n) => n.id === id);
              if (existing)
                setNote({ id, at: existing.at, text: existing.text });
            }}
            onMeasure={(from, to) => {
              setScaling((s) => s && { ...s, from, to });
              setTool("select");
            }}
            images={images}
            readOnly={readOnly}
            faults={faults}
            fitKey={fitKey}
            sheetNumber={sheetNumber}
            revealKey={revealKey}
            zoomRef={zoom}
          />
          <CanvasHint
            tool={tool}
            plan={plan}
            selection={chosen}
            readOnly={readOnly}
            shown={help.hints}
            onHide={() => help.setHints(false)}
          />
        </Box>
        {details && (
          <Inspector
            plan={plan}
            layout={layout}
            selection={chosen}
            onChange={change}
            onSelect={setSelection}
            onDuplicate={() =>
              paste(copyItems(plan, chosen), { x: step * 5, y: -step * 5 })
            }
            onDelete={remove}
            onScaleBackdrop={(id) => {
              setScaling({ id, lengthMm: "" });
              setTool("measure");
            }}
            onSaveAsSymbol={
              appStorage === "read-write" &&
              drawableShapes(plan.shapes.filter((s) => chosen.includes(s.id)))
                .length
                ? saveAsSymbol
                : undefined
            }
            layerId={layerId}
            onLayer={setLayerId}
            readOnly={readOnly}
            faults={faults}
          />
        )}
      </Box>
      <Help help={help} tools={TOOLS} />
      <Modal
        opened={conflict}
        onClose={() => {}}
        withCloseButton={false}
        closeOnClickOutside={false}
        closeOnEscape={false}
        title="This plan was changed somewhere else"
        centered
      >
        <Stack gap="sm">
          <Text size="sm">
            Someone else, or AdamRMS AI, saved this plan while you had it open.
            Your changes haven't been saved. Choose which plan to carry on with.
          </Text>
          <Text size="sm" c="dimmed">
            Keeping yours replaces what they saved. Loading theirs puts your
            plan one step back, so Undo returns to it.
          </Text>
          <Group justify="flex-end">
            <Button
              variant="default"
              loading={settling}
              onClick={() => settle(false)}
            >
              Load their plan
            </Button>
            <Button loading={settling} onClick={() => settle(true)}>
              Keep my plan
            </Button>
          </Group>
        </Stack>
      </Modal>
      <Modal
        opened={deleted}
        onClose={() => {}}
        withCloseButton={false}
        closeOnClickOutside={false}
        closeOnEscape={false}
        title="This plan was deleted"
        centered
      >
        <Stack gap="sm">
          <Text size="sm">
            Someone deleted this plan while you had it open. Your latest changes
            haven't been saved. Save what you have here as a new plan, or close
            it.
          </Text>
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                void adamrms().ui.unsaved(false);
                onClose();
              }}
            >
              Close plan
            </Button>
            <Button
              onClick={() => {
                // With no file to replace, the next save makes a new one.
                file.current = null;
                stopped.current = false;
                setDeleted(false);
                void save();
              }}
            >
              Save as new plan
            </Button>
          </Group>
        </Stack>
      </Modal>
      <Modal
        opened={closing}
        onClose={() => setClosing(false)}
        title="Close without saving?"
        centered
      >
        <Stack gap="sm">
          <Text size="sm">
            Your latest changes haven't been saved. Closing the plan loses them.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setClosing(false)}>
              Keep editing
            </Button>
            <Button
              color="red"
              onClick={() => {
                notifications.hide(SAVE_FAILED);
                void adamrms().ui.unsaved(false);
                // Nothing more is written once the member has chosen to lose it.
                stopped.current = true;
                onClose();
              }}
            >
              Close plan
            </Button>
          </Group>
        </Stack>
      </Modal>
      <Modal
        opened={!!scaling?.from}
        onClose={() => setScaling(null)}
        title="Set the picture's scale"
      >
        <Stack>
          <NumberInput
            label="Distance between the two points"
            description="As it is in the real world. For example: 8000 for a stage 8 m wide."
            suffix=" mm"
            min={1}
            data-autofocus
            value={scaling?.lengthMm ?? ""}
            onChange={(lengthMm) => setScaling((s) => s && { ...s, lengthMm })}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setScaling(null)}>
              Cancel
            </Button>
            <Button onClick={applyScale} disabled={!Number(scaling?.lengthMm)}>
              Set scale
            </Button>
          </Group>
        </Stack>
      </Modal>
      {paperwork && (
        <Box
          style={{
            height: "45%",
            flexShrink: 0,
            overflow: "auto",
            borderTop: "1px solid var(--mantine-color-default-border)",
          }}
        >
          <Paperwork
            plan={plan}
            onChange={change}
            selectedIds={selectedFixtures}
            onSelect={(ids) => {
              setSelection(ids);
              setRevealKey((n) => n + 1);
            }}
            readOnly={readOnly}
            layouts={layouts}
            onLayoutsChange={
              appStorage === "read-write" ? saveLayouts : undefined
            }
          />
        </Box>
      )}
      <OwnSymbols
        opened={symbolsOpen !== null}
        onClose={() => setSymbolsOpen(null)}
        symbols={ownSymbols}
        onSymbolsChange={setOwnSymbols}
        canChange={appStorage === "read-write"}
        starting={symbolsOpen?.starting ?? null}
        onUse={readOnly ? undefined : chooseOwn}
      />
      <Modal
        opened={equipment}
        onClose={() => setEquipment(false)}
        title="Equipment"
        size="60rem"
      >
        {equipment && (
          <EquipmentPanel
            plan={plan}
            onChange={readOnly ? undefined : change}
          />
        )}
      </Modal>
      <Modal
        opened={note !== null}
        onClose={() => setNote(null)}
        title={note?.id ? "Edit note" : "New note"}
      >
        <Stack>
          <Textarea
            aria-label="Note"
            autosize
            minRows={2}
            data-autofocus
            value={note?.text ?? ""}
            onChange={(e) => {
              const text = e.currentTarget.value;
              setNote((n) => n && { ...n, text });
            }}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setNote(null)}>
              Cancel
            </Button>
            <Button onClick={saveNote}>{note?.id ? "Save" : "Add note"}</Button>
          </Group>
        </Stack>
      </Modal>
    </Box>
  );
}
