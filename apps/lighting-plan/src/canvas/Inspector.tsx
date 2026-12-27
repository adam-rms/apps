// The panel beside the drawing. With something selected it shows that thing's details to change,
// and what can be done with the selection. With nothing selected it shows the plan's layers.
import { useEffect, useState, type ReactNode } from "react";
import {
  ActionIcon,
  Button,
  Chip,
  Checkbox,
  ColorInput,
  Divider,
  Group,
  Menu,
  NumberInput,
  Popover,
  ScrollArea,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconCopy,
  IconCopyPlus,
  IconItalic,
  IconListNumbers,
  IconSelectAll,
  IconEye,
  IconEyeOff,
  IconFlipVertical,
  IconLayoutAlignLeft,
  IconLock,
  IconLockOpen,
  IconPlus,
  IconPrinter,
  IconPrinterOff,
  IconRuler2,
  IconStackBack,
  IconStackFront,
  IconTrash,
} from "@tabler/icons-react";
import {
  layerSchema,
  uid,
  type Cell,
  type Fixture,
  type FixtureField,
  type PlanDocument,
  type Point,
} from "../model";
import {
  alignItems,
  distributeItems,
  groupItems,
  mirrorItems,
  reorderItems,
  ungroupItems,
  type Edge,
} from "./arrange";
import { copyItems, moveItems, pasteClip, rotateItems } from "./edit";
import {
  addressesTaken,
  cellsOf,
  numberCells,
  spaceCells,
  withCell,
} from "./cells";
import { FIELD_NAMES, PLACES, placeLabel, placeOf, type Place } from "./labels";
import { formatLength, parseLength, type Units } from "./units";
import { renumberUnits, TEXT_FIELDS } from "../paperwork/edits";
import { LABEL_FIELDS } from "../model";
import { BUTTON_TIPS, Tip } from "../help";
import { fixturePlace, positionsById, sheet, type Layout } from "./layout";
import { FixtureStock } from "../adamrms/FixtureStock";
import type { Fault } from "../adamrms/faults";

// --- Fields that change the plan once, when they're left, so typing isn't an undo step a key ---

function TextField({
  label,
  value,
  onCommit,
  multiline,
  disabled,
  maxLength,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  multiline?: boolean;
  disabled?: boolean;
  /** The most characters the plan document holds for this. */
  maxLength: number;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const props = {
    label,
    size: "xs" as const,
    value: draft,
    disabled,
    maxLength,
    onBlur: () => draft !== value && onCommit(draft),
  };
  return multiline ? (
    <Textarea
      {...props}
      autosize
      minRows={2}
      onChange={(e) => setDraft(e.currentTarget.value)}
    />
  ) : (
    <TextInput
      {...props}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

function NumberField({
  label,
  value,
  onCommit,
  suffix,
  min,
  max,
  step,
  disabled,
}: {
  label: string;
  value: number | null;
  /** Called with null when the field is emptied. */
  onCommit: (value: number | null) => void;
  suffix?: string;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<number | string>(value ?? "");
  useEffect(() => setDraft(value ?? ""), [value]);
  const commit = () => {
    const next = draft === "" ? null : Number(draft);
    if (next !== value && (next === null || Number.isFinite(next)))
      onCommit(next);
  };
  return (
    <NumberInput
      label={label}
      size="xs"
      value={draft}
      onChange={setDraft}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      suffix={suffix}
      min={min}
      max={max}
      step={step}
      decimalScale={2}
      disabled={disabled}
    />
  );
}

/** A length, shown in the plan's units and typed in any: 2400, 2.4m, 8' 6". */
function LengthField({
  label,
  value,
  onCommit,
  units,
  min,
  max,
  disabled,
}: {
  label: string;
  value: number | null;
  /** Called with null when the field is emptied. */
  onCommit: (value: number | null) => void;
  units: Units;
  min?: number;
  max?: number;
  disabled?: boolean;
}) {
  const shown = value === null ? "" : formatLength(value, units);
  const [draft, setDraft] = useState(shown);
  const [error, setError] = useState(false);
  useEffect(() => {
    setDraft(shown);
    setError(false);
  }, [shown]);
  const commit = () => {
    if (draft === shown) return;
    if (!draft.trim()) return onCommit(null);
    const typed = parseLength(draft, units);
    if (typed === null) return setError(true);
    const next = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, typed));
    if (next === value) setDraft(shown);
    else onCommit(next);
  };
  return (
    <TextInput
      label={label}
      size="xs"
      value={draft}
      error={error}
      disabled={disabled}
      onChange={(e) => {
        setDraft(e.currentTarget.value);
        setError(false);
      }}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

const round = (n: number) => Math.round(n * 100) / 100;

const SHOWN_IN = [
  { value: "both", label: "Both layouts" },
  { value: "scaled", label: "To scale only" },
  { value: "schematic", label: "Schematic only" },
];

const DASHES: Record<string, number[]> = {
  solid: [],
  dashed: [3, 1.5],
  dotted: [0.5, 1],
  "centre line": [6, 1.5, 1, 1.5],
};

export interface InspectorProps {
  plan: PlanDocument;
  layout: Layout;
  /** What's selected that can be changed. */
  selection: string[];
  onChange: (next: PlanDocument, label: string) => void;
  onSelect: (ids: string[]) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** Starts measuring a backdrop between two points, to set its scale. */
  onScaleBackdrop: (id: string) => void;
  /** Starts one of the organisation's own symbols from the shapes selected, when that can be done. */
  onSaveAsSymbol?: () => void;
  /** The layer new things go on. */
  layerId: string;
  onLayer: (id: string) => void;
  readOnly: boolean;
  /** Open maintenance jobs on fixtures' assets, by fixture id. */
  faults: ReadonlyMap<string, Fault[]>;
}

export function Inspector(props: InspectorProps) {
  return (
    <ScrollArea
      w={280}
      style={{
        flexShrink: 0,
        borderLeft: "1px solid var(--mantine-color-default-border)",
      }}
    >
      <Stack gap="xs" p="sm">
        {props.selection.length ? (
          <Selected {...props} />
        ) : (
          <Layers {...props} />
        )}
      </Stack>
    </ScrollArea>
  );
}

// --- Layers ---

function Layers({
  plan,
  onChange,
  layerId,
  onLayer,
  readOnly,
}: InspectorProps) {
  const set = (id: string, patch: Partial<PlanDocument["layers"][number]>) =>
    onChange(
      {
        ...plan,
        layers: plan.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      },
      "Change layer",
    );
  const add = () => {
    const layer = layerSchema.parse({
      id: uid(),
      name: `Layer ${plan.layers.length + 1}`,
    });
    onChange({ ...plan, layers: [...plan.layers, layer] }, "Add layer");
    onLayer(layer.id);
  };
  /** Deletes a layer. What was on it moves to the layer below, or the one above the bottom. */
  const remove = (id: string) => {
    const index = plan.layers.findIndex((l) => l.id === id);
    const to = plan.layers[index > 0 ? index - 1 : 1].id;
    const move = <T extends { layerId: string }>(list: T[]) =>
      list.map((item) =>
        item.layerId === id ? { ...item, layerId: to } : item,
      );
    onChange(
      {
        ...plan,
        layers: plan.layers.filter((l) => l.id !== id),
        positions: move(plan.positions),
        fixtures: move(plan.fixtures),
        shapes: move(plan.shapes),
        notes: move(plan.notes),
        backdrops: move(plan.backdrops),
      },
      "Delete layer",
    );
    if (layerId === id) onLayer(to);
  };
  const toggle = (
    label: string,
    on: boolean,
    On: typeof IconEye,
    Off: typeof IconEye,
    click: () => void,
  ) => (
    <Tooltip label={label}>
      <ActionIcon
        variant="subtle"
        color={on ? undefined : "gray"}
        aria-label={label}
        aria-pressed={on}
        disabled={readOnly}
        onClick={click}
      >
        {on ? <On size={16} /> : <Off size={16} />}
      </ActionIcon>
    </Tooltip>
  );

  return (
    <>
      <Group justify="space-between">
        <Text fw={600} size="sm">
          Layers
        </Text>
        {!readOnly && (
          <Button
            size="compact-xs"
            variant="default"
            leftSection={<IconPlus size={14} />}
            onClick={add}
          >
            New layer
          </Button>
        )}
      </Group>
      <Text size="xs" c="dimmed">
        Drawn from the bottom of this list up. New things go on the layer chosen
        in the toolbar.
      </Text>
      {[...plan.layers].reverse().map((layer) => (
        <Stack key={layer.id} gap={2}>
          <TextField
            label=""
            value={layer.name}
            maxLength={100}
            disabled={readOnly}
            onCommit={(name) => name.trim() && set(layer.id, { name })}
          />
          <Group gap={2}>
            {toggle(
              layer.visible ? "Hide layer" : "Show layer",
              layer.visible,
              IconEye,
              IconEyeOff,
              () => set(layer.id, { visible: !layer.visible }),
            )}
            {toggle(
              layer.locked ? "Unlock layer" : "Lock layer",
              !layer.locked,
              IconLockOpen,
              IconLock,
              () => set(layer.id, { locked: !layer.locked }),
            )}
            {toggle(
              layer.printed ? "Leave off the printed plan" : "Print layer",
              layer.printed,
              IconPrinter,
              IconPrinterOff,
              () => set(layer.id, { printed: !layer.printed }),
            )}
            <Checkbox
              size="xs"
              ml="xs"
              label="Grey"
              checked={layer.greyed}
              disabled={readOnly}
              onChange={(e) =>
                set(layer.id, { greyed: e.currentTarget.checked })
              }
            />
            {!readOnly && plan.layers.length > 1 && (
              <Tooltip label="Delete layer">
                <ActionIcon
                  variant="subtle"
                  color="red"
                  ml="auto"
                  aria-label={`Delete layer ${layer.name}`}
                  onClick={() => remove(layer.id)}
                >
                  <IconTrash size={16} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        </Stack>
      ))}
    </>
  );
}

// --- The selection ---

function Selected(props: InspectorProps) {
  const { plan, layout, selection, onChange, onDuplicate, onDelete, readOnly } =
    props;
  const { onSaveAsSymbol } = props;
  const chosen = new Set(selection);
  const fixtures = plan.fixtures.filter((f) => chosen.has(f.id));
  const positions = plan.positions.filter((p) => chosen.has(p.id));
  const shapes = plan.shapes.filter((s) => chosen.has(s.id));
  const notes = plan.notes.filter((n) => chosen.has(n.id));
  const backdrops = plan.backdrops.filter((b) => chosen.has(b.id));
  const all = [...positions, ...fixtures, ...shapes, ...notes, ...backdrops];
  const grouped = all.some((item) => item.groupId);

  const kinds = [
    [fixtures.length, "fixture", "fixtures"],
    [positions.length, "position", "positions"],
    [shapes.length, "shape", "shapes"],
    [notes.length, "note", "notes"],
    [backdrops.length, "backdrop", "backdrops"],
  ] as const;
  const title = kinds
    .filter(([count]) => count)
    .map(([count, one, many]) => `${count} ${count === 1 ? one : many}`)
    .join(", ");

  const act = (next: PlanDocument, label: string) => onChange(next, label);
  const align = (edge: Edge) =>
    act(alignItems(plan, selection, edge, layout), "Align");
  const layerIds = new Set(all.map((item) => item.layerId));
  const setLayer = (layerId: string) => {
    const move = <T extends { id: string; layerId: string }>(list: T[]) =>
      list.map((item) => (chosen.has(item.id) ? { ...item, layerId } : item));
    act(
      {
        ...plan,
        positions: move(plan.positions),
        fixtures: move(plan.fixtures),
        shapes: move(plan.shapes),
        notes: move(plan.notes),
        backdrops: move(plan.backdrops),
      },
      "Move to layer",
    );
  };

  return (
    <>
      <Text fw={600} size="sm">
        {title}
      </Text>
      {!readOnly && (
        <>
          <Group gap={4}>
            <Tooltip label="Bring to front">
              <ActionIcon
                variant="default"
                aria-label="Bring to front"
                onClick={() =>
                  act(reorderItems(plan, selection, "front"), "Bring to front")
                }
              >
                <IconStackFront size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Send to back">
              <ActionIcon
                variant="default"
                aria-label="Send to back"
                onClick={() =>
                  act(reorderItems(plan, selection, "back"), "Send to back")
                }
              >
                <IconStackBack size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Mirror across the centre line">
              <ActionIcon
                variant="default"
                aria-label="Mirror across the centre line"
                onClick={() =>
                  act(mirrorItems(plan, selection, layout), "Mirror")
                }
              >
                <IconFlipVertical size={16} />
              </ActionIcon>
            </Tooltip>
            <Menu position="bottom-start">
              <Menu.Target>
                <Tooltip label="Align and space">
                  <ActionIcon
                    variant="default"
                    aria-label="Align and space"
                    disabled={selection.length < 2}
                  >
                    <IconLayoutAlignLeft size={16} />
                  </ActionIcon>
                </Tooltip>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item onClick={() => align("left")}>Align left</Menu.Item>
                <Menu.Item onClick={() => align("centre")}>
                  Align centres
                </Menu.Item>
                <Menu.Item onClick={() => align("right")}>
                  Align right
                </Menu.Item>
                <Menu.Item onClick={() => align("top")}>Align top</Menu.Item>
                <Menu.Item onClick={() => align("middle")}>
                  Align middles
                </Menu.Item>
                <Menu.Item onClick={() => align("bottom")}>
                  Align bottom
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                  onClick={() =>
                    act(
                      distributeItems(plan, selection, "x", layout),
                      "Space evenly",
                    )
                  }
                >
                  Space evenly across
                </Menu.Item>
                <Menu.Item
                  onClick={() =>
                    act(
                      distributeItems(plan, selection, "y", layout),
                      "Space evenly",
                    )
                  }
                >
                  Space evenly up and down
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
            <Tooltip label="Duplicate">
              <ActionIcon
                variant="default"
                aria-label="Duplicate"
                onClick={onDuplicate}
              >
                <IconCopy size={16} />
              </ActionIcon>
            </Tooltip>
            <Repeat {...props} />
            <Tooltip label="Delete">
              <ActionIcon
                variant="default"
                color="red"
                aria-label="Delete"
                onClick={onDelete}
              >
                <IconTrash size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
          <Group gap={4}>
            <Button
              size="compact-xs"
              variant="default"
              disabled={selection.length < 2}
              onClick={() => act(groupItems(plan, selection), "Group")}
            >
              Group
            </Button>
            <Button
              size="compact-xs"
              variant="default"
              disabled={!grouped}
              onClick={() => act(ungroupItems(plan, selection), "Ungroup")}
            >
              Ungroup
            </Button>
            {onSaveAsSymbol && (
              <Tip {...BUTTON_TIPS.saveAsSymbol}>
                <Button
                  size="compact-xs"
                  variant="default"
                  onClick={onSaveAsSymbol}
                >
                  Save as symbol
                </Button>
              </Tip>
            )}
          </Group>
          <Select
            label="Layer"
            size="xs"
            allowDeselect={false}
            placeholder="Several layers"
            data={plan.layers.map((l) => ({ value: l.id, label: l.name }))}
            value={layerIds.size === 1 ? [...layerIds][0] : null}
            onChange={(value) => value && setLayer(value)}
          />
        </>
      )}
      {fixtures.length > 0 && fixtures.length === all.length && (
        <FixtureFields {...props} fixtures={fixtures} />
      )}
      {positions.length === 1 && all.length === 1 && (
        <PositionFields {...props} id={positions[0].id} />
      )}
      {shapes.length > 0 && shapes.length === all.length && (
        <ShapeFields {...props} ids={shapes.map((s) => s.id)} />
      )}
      {notes.length > 0 && notes.length === all.length && (
        <NoteFields {...props} ids={notes.map((n) => n.id)} />
      )}
      {backdrops.length === 1 && all.length === 1 && (
        <BackdropFields {...props} id={backdrops[0].id} />
      )}
    </>
  );
}

/** Copies the selection several times in a row, a set distance apart. */
function Repeat({
  plan,
  layout,
  selection,
  onChange,
  onSelect,
}: InspectorProps) {
  const [opened, setOpened] = useState(false);
  const [copies, setCopies] = useState<number | string>(3);
  const [across, setAcross] = useState<number | null>(1000);
  const [upstage, setUpstage] = useState<number | null>(0);
  const repeat = () => {
    const clip = copyItems(plan, selection);
    let next = plan;
    const ids = [...selection];
    for (let i = 1; i <= Math.min(Number(copies) || 0, 100); i++) {
      const pasted = pasteClip(
        next,
        clip,
        { x: (across ?? 0) * i, y: (upstage ?? 0) * i },
        layout,
      );
      next = pasted.plan;
      ids.push(...pasted.ids);
    }
    if (next === plan) return;
    onChange(next, "Repeat in a row");
    onSelect(ids);
    setOpened(false);
  };
  return (
    <Popover opened={opened} onChange={setOpened} withArrow trapFocus>
      <Popover.Target>
        <Tooltip label="Repeat in a row">
          <ActionIcon
            variant="default"
            aria-label="Repeat in a row"
            onClick={() => setOpened((o) => !o)}
          >
            <IconCopyPlus size={16} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs" w={200}>
          <NumberInput
            label="Copies"
            size="xs"
            min={1}
            max={100}
            value={copies}
            onChange={setCopies}
          />
          <LengthField
            label="Each one across by"
            units={plan.page.units}
            value={across}
            onCommit={setAcross}
          />
          <LengthField
            label="Each one upstage by"
            units={plan.page.units}
            value={upstage}
            onCommit={setUpstage}
          />
          <Button size="xs" onClick={repeat}>
            Repeat
          </Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <>
    <Divider label={title} labelPosition="left" mt={4} />
    {children}
  </>
);

/** `value` if every one of `items` has it for `key`, or `otherwise` if they differ. */
function shared<T, K extends keyof T>(
  items: T[],
  key: K,
  otherwise: T[K],
): T[K] {
  const first = items[0][key];
  return items.every((item) => item[key] === first) ? first : otherwise;
}

function FixtureFields({
  plan,
  layout,
  onChange,
  onSelect,
  readOnly,
  faults,
  fixtures,
}: InspectorProps & { fixtures: Fixture[] }) {
  const ids = fixtures.map((f) => f.id);
  const chosen = new Set(ids);
  const set = (patch: Partial<Fixture>, label: string) =>
    onChange(
      {
        ...plan,
        fixtures: plan.fixtures.map((f) => {
          if (!chosen.has(f.id)) return f;
          const changed = { ...f, ...patch };
          // What lays its cells out across its addresses has changed, so they move too.
          return "address" in patch ||
            "universe" in patch ||
            "mode" in patch ||
            "typeId" in patch
            ? spaceCells(
                changed,
                plan.fixtureTypes.find((t) => t.id === changed.typeId),
              )
            : changed;
        }),
      },
      label,
    );
  const one = fixtures.length === 1 ? fixtures[0] : null;
  const positions = positionsById(plan);
  const drawn = one && fixturePlace(one, layout, positions);
  const moveTo = (to: Partial<Point>) => {
    if (!drawn) return;
    onChange(
      moveItems(
        plan,
        ids,
        {
          x: (to.x ?? drawn.at.x) - drawn.at.x,
          y: (to.y ?? drawn.at.y) - drawn.at.y,
        },
        layout,
        60,
      ),
      "Move",
    );
  };
  const typeIds = new Set(fixtures.map((f) => f.typeId));
  const type =
    typeIds.size === 1
      ? plan.fixtureTypes.find((t) => t.id === fixtures[0].typeId)
      : undefined;
  const setLabels = (labels: NonNullable<typeof type>["labels"]) =>
    type &&
    onChange(
      {
        ...plan,
        fixtureTypes: plan.fixtureTypes.map((t) =>
          t === type ? { ...t, labels } : t,
        ),
      },
      "Lay out labels",
    );
  /** Gives every other type on the plan the same labels on the same sides of its own symbol. */
  const labelEveryType = () => {
    if (!type) return;
    const scale = sheet(plan, layout).scale;
    onChange(
      {
        ...plan,
        fixtureTypes: plan.fixtureTypes.map((other) => {
          if (other === type) return other;
          let labels: typeof type.labels = [];
          for (const slot of type.labels) {
            const sized = [...labels, { ...slot, offset: { x: 0, y: 0 } }];
            labels = placeLabel(
              { ...other, labels: sized },
              slot.field,
              placeOf(type, slot),
              scale,
            );
          }
          return { ...other, labels };
        }),
      },
      "Label every type",
    );
  };
  /** Selects every fixture that shares one of the chosen fixtures' values for `key`. */
  const selectSame = (
    key: "typeId" | "positionId" | "purpose" | "colour" | "gobo",
  ) => {
    const values = new Set(fixtures.map((f) => f[key]));
    onSelect(plan.fixtures.filter((f) => values.has(f[key])).map((f) => f.id));
  };
  const text = (field: Exclude<FixtureField, "address">) => (
    <TextField
      key={field}
      label={FIELD_NAMES[field]}
      value={shared(fixtures, field, "")}
      maxLength={TEXT_FIELDS[field]}
      disabled={readOnly}
      multiline={field === "notes"}
      onCommit={(value) => set({ [field]: value }, `Set ${field}`)}
    />
  );

  return (
    <>
      <Section title="Fixture">
        <Select
          label="Type"
          size="xs"
          searchable
          allowDeselect={false}
          placeholder="Several types"
          disabled={readOnly}
          data={plan.fixtureTypes.map((t) => ({ value: t.id, label: t.name }))}
          value={typeIds.size === 1 ? fixtures[0].typeId : null}
          onChange={(typeId) => typeId && set({ typeId }, "Change type")}
        />
        {one && (
          <Text size="xs" c={one.positionId ? "dimmed" : "orange"}>
            {one.positionId
              ? `On ${positions.get(one.positionId)?.name}. The position is highlighted on the drawing.`
              : "Not on a position. Drag it onto one and it snaps on. An orange dot marks every fixture that isn't on one."}
          </Text>
        )}
        {drawn && (
          <Group grow gap="xs">
            <LengthField
              label="Across"
              units={plan.page.units}
              value={round(drawn.at.x)}
              disabled={readOnly}
              onCommit={(x) => x !== null && moveTo({ x })}
            />
            <LengthField
              label="Upstage"
              units={plan.page.units}
              value={round(drawn.at.y)}
              disabled={readOnly}
              onCommit={(y) => y !== null && moveTo({ y })}
            />
          </Group>
        )}
        {drawn && (
          <NumberField
            label="Rotation"
            suffix="°"
            value={round(drawn.rotation)}
            disabled={readOnly}
            onCommit={(to) =>
              to !== null &&
              onChange(
                rotateItems(plan, ids, to - drawn.rotation, layout),
                "Rotate",
              )
            }
          />
        )}
        <Switch
          size="xs"
          label="In use"
          description="Off draws it in grey and leaves it out of the hookup."
          checked={shared(fixtures, "inUse", true)}
          disabled={readOnly}
          onChange={(e) =>
            set({ inUse: e.currentTarget.checked }, "Set in use")
          }
        />
        <ColorInput
          label="Fill"
          size="xs"
          placeholder="None"
          disabled={readOnly}
          value={shared(fixtures, "fill", null) ?? ""}
          onChangeEnd={(fill) => set({ fill: fill || null }, "Set fill")}
        />
      </Section>
      <Section title="Paperwork">
        <Group grow gap="xs">
          {text("unit")}
          {text("channel")}
        </Group>
        <Group grow gap="xs">
          {text("dimmer")}
          {text("circuit")}
        </Group>
        {one && (
          <Group grow gap="xs">
            <NumberField
              label="Universe"
              min={1}
              max={32768}
              value={one.universe}
              disabled={readOnly}
              onCommit={(universe) => set({ universe }, "Set universe")}
            />
            <NumberField
              label="Address"
              min={1}
              max={512}
              value={one.address}
              disabled={readOnly}
              onCommit={(address) => set({ address }, "Set address")}
            />
          </Group>
        )}
        {type && type.modes.length > 0 && (
          <Select
            label="Mode"
            size="xs"
            placeholder="Several modes"
            description={
              one
                ? addressesTaken(type, one.mode).all === 1
                  ? "Takes 1 address."
                  : `Takes ${addressesTaken(type, one.mode).all} addresses.`
                : undefined
            }
            disabled={readOnly}
            data={type.modes.map((mode) => ({
              value: mode.name,
              label: `${mode.name} (${mode.addresses})`,
            }))}
            value={shared(fixtures, "mode", "") || null}
            onChange={(mode) => set({ mode: mode ?? "" }, "Set mode")}
          />
        )}
        <Group grow gap="xs">
          {text("colour")}
          {text("gobo")}
        </Group>
        {text("purpose")}
        {text("notes")}
      </Section>
      {type && (
        <Section title="Cells">
          <NumberField
            label={`Cells in every ${type.shortName || type.name}`}
            min={1}
            max={64}
            value={type.cells}
            disabled={readOnly}
            onCommit={(cells) =>
              cells !== null &&
              onChange(
                {
                  ...plan,
                  fixtureTypes: plan.fixtureTypes.map((t) =>
                    t.id === type.id ? { ...t, cells } : t,
                  ),
                  fixtures: plan.fixtures.map((f) =>
                    f.typeId === type.id
                      ? { ...f, otherCells: f.otherCells.slice(0, cells - 1) }
                      : f,
                  ),
                },
                "Set cells",
              )
            }
          />
          <Text size="xs" c="dimmed">
            A fixture with several cells, such as a batten with four circuits,
            has a channel, address and colour for each. The fields above are its
            first cell. In a mode, the cells share the mode's addresses.
          </Text>
          {type.cells > 1 && !readOnly && (
            <Button
              size="compact-xs"
              variant="default"
              onClick={() =>
                onChange(
                  {
                    ...plan,
                    fixtures: plan.fixtures.map((f) =>
                      chosen.has(f.id) ? numberCells(f, type) : f,
                    ),
                  },
                  "Number cells",
                )
              }
            >
              Number cells on from the first
            </Button>
          )}
          {one &&
            cellsOf(one, type.cells)
              .slice(1)
              .map((cell, i) => {
                const index = i + 1;
                const setCell = (patch: Partial<Cell>) =>
                  onChange(
                    {
                      ...plan,
                      fixtures: plan.fixtures.map((f) =>
                        f.id === one.id ? withCell(f, index, patch) : f,
                      ),
                    },
                    "Set cell",
                  );
                const n = index + 1;
                return (
                  <Group key={index} grow gap="xs">
                    <TextField
                      label={`Channel ${n}`}
                      value={cell.channel}
                      maxLength={TEXT_FIELDS.channel}
                      disabled={readOnly}
                      onCommit={(channel) => setCell({ channel })}
                    />
                    <NumberField
                      label={`Address ${n}`}
                      min={1}
                      max={512}
                      value={cell.address}
                      disabled={readOnly}
                      onCommit={(address) =>
                        setCell({
                          address,
                          universe: cell.universe ?? one.universe,
                        })
                      }
                    />
                    <TextField
                      label={`Colour ${n}`}
                      value={cell.colour}
                      maxLength={TEXT_FIELDS.colour}
                      disabled={readOnly}
                      onCommit={(colour) => setCell({ colour })}
                    />
                  </Group>
                );
              })}
        </Section>
      )}
      <Menu position="bottom-start" withinPortal>
        <Menu.Target>
          <Button
            size="compact-xs"
            variant="default"
            leftSection={<IconSelectAll size={14} />}
          >
            Select others with the same
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item onClick={() => selectSame("typeId")}>Type</Menu.Item>
          <Menu.Item onClick={() => selectSame("positionId")}>
            Position
          </Menu.Item>
          <Menu.Item onClick={() => selectSame("purpose")}>Purpose</Menu.Item>
          <Menu.Item onClick={() => selectSame("colour")}>Colour</Menu.Item>
          <Menu.Item onClick={() => selectSame("gobo")}>Gobo</Menu.Item>
        </Menu.Dropdown>
      </Menu>
      {type && (
        <Section title={`Written beside every ${type.shortName || type.name}`}>
          {LABEL_FIELDS.map((field) => {
            const slot = type.labels.find((l) => l.field === field);
            return (
              <Group key={field} gap="xs" wrap="nowrap" align="flex-end">
                <Select
                  label={FIELD_NAMES[field]}
                  aria-label={`Where ${FIELD_NAMES[field].toLowerCase()} is written`}
                  size="xs"
                  style={{ flex: 1 }}
                  allowDeselect={false}
                  disabled={readOnly}
                  data={[{ value: "", label: "Not written" }, ...PLACES]}
                  value={slot ? placeOf(type, slot) : ""}
                  onChange={(place) =>
                    setLabels(
                      placeLabel(
                        type,
                        field,
                        (place || null) as Place | null,
                        sheet(plan, layout).scale,
                      ),
                    )
                  }
                />
                {slot && (
                  <ActionIcon
                    variant={slot.italic ? "light" : "default"}
                    size="md"
                    aria-label={`Write ${FIELD_NAMES[field].toLowerCase()} in italics`}
                    aria-pressed={slot.italic}
                    disabled={readOnly}
                    style={{ flexGrow: 0 }}
                    onClick={() =>
                      setLabels(
                        type.labels.map((l) =>
                          l === slot ? { ...l, italic: !l.italic } : l,
                        ),
                      )
                    }
                  >
                    <IconItalic size={14} />
                  </ActionIcon>
                )}
                {slot && (
                  <Select
                    aria-label={`Shape round ${FIELD_NAMES[field].toLowerCase()}`}
                    size="xs"
                    w={92}
                    allowDeselect={false}
                    disabled={readOnly}
                    data={[
                      { value: "none", label: "Plain" },
                      { value: "circle", label: "Circle" },
                      { value: "hexagon", label: "Hexagon" },
                      { value: "box", label: "Box" },
                    ]}
                    value={slot.frame}
                    onChange={(frame) =>
                      frame &&
                      setLabels(
                        type.labels.map((l) =>
                          l === slot
                            ? { ...l, frame: frame as typeof l.frame }
                            : l,
                        ),
                      )
                    }
                  />
                )}
              </Group>
            );
          })}
          <Text size="xs" c="dimmed">
            A label is written once its field is filled in. Select one fixture
            and drag a label to move it on that fixture alone.
          </Text>
          {!readOnly && plan.fixtureTypes.length > 1 && (
            <Button
              size="compact-xs"
              variant="default"
              onClick={labelEveryType}
            >
              Use these labels on every type
            </Button>
          )}
          {fixtures.some((f) => Object.keys(f.labelOffsets).length > 0) &&
            !readOnly && (
              <Button
                size="compact-xs"
                variant="default"
                onClick={() => set({ labelOffsets: {} }, "Put labels back")}
              >
                Put moved labels back
              </Button>
            )}
        </Section>
      )}
      <Section title="Stock">
        <FixtureStock
          plan={plan}
          fixtures={fixtures}
          type={type}
          faults={faults}
          onChange={set}
          readOnly={readOnly}
        />
      </Section>
      {type && type.labels.length > 0 && (
        <Section title="Written beside this fixture">
          {type.labels.map((slot) => (
            <Checkbox
              key={slot.field}
              size="xs"
              label={FIELD_NAMES[slot.field]}
              disabled={readOnly}
              checked={fixtures.every(
                (f) => !f.hiddenLabels.includes(slot.field),
              )}
              onChange={(e) => {
                const show = e.currentTarget.checked;
                onChange(
                  {
                    ...plan,
                    fixtures: plan.fixtures.map((f) =>
                      chosen.has(f.id)
                        ? {
                            ...f,
                            hiddenLabels: show
                              ? f.hiddenLabels.filter((x) => x !== slot.field)
                              : [...new Set([...f.hiddenLabels, slot.field])],
                          }
                        : f,
                    ),
                  },
                  show ? "Show label" : "Hide label",
                );
              }}
            />
          ))}
        </Section>
      )}
    </>
  );
}

function PositionFields({
  plan,
  onChange,
  readOnly,
  id,
}: InspectorProps & { id: string }) {
  const position = plan.positions.find((p) => p.id === id)!;
  const set = (patch: Partial<typeof position>, label: string) =>
    onChange(
      {
        ...plan,
        positions: plan.positions.map((p) =>
          p.id === id ? { ...p, ...patch } : p,
        ),
      },
      label,
    );
  const count = plan.fixtures.filter((f) => f.positionId === id).length;
  /**
   * A boom or a floor position is one point on the plan, and the others are lines. Changing kind
   * turns one into the other about its middle, and gives a truss or a ladder a width to draw.
   */
  const setKind = (kind: typeof position.kind) => {
    const spot = kind === "boom" || kind === "floor";
    const reshape = (path: Point[]): Point[] => {
      const first = path[0];
      const last = path[path.length - 1];
      const middle = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
      if (spot) return [middle];
      return path.length > 1
        ? path
        : [
            { x: middle.x - 1000, y: middle.y },
            { x: middle.x + 1000, y: middle.y },
          ];
    };
    const widths = { truss: 290, ladder: 450, bar: 48 } as Record<
      string,
      number
    >;
    const standard = Object.values(widths).includes(position.widthMm);
    set(
      {
        kind,
        path: reshape(position.path),
        schematic: position.schematic && {
          path: reshape(position.schematic.path),
        },
        widthMm:
          standard && widths[kind] !== undefined
            ? widths[kind]
            : position.widthMm,
      },
      "Set kind",
    );
  };

  return (
    <Section title="Position">
      <TextField
        label="Name"
        value={position.name}
        maxLength={100}
        disabled={readOnly}
        onCommit={(name) => set({ name }, "Rename position")}
      />
      <Select
        label="Kind"
        size="xs"
        allowDeselect={false}
        disabled={readOnly}
        data={[
          { value: "bar", label: "Bar" },
          { value: "truss", label: "Truss" },
          { value: "boom", label: "Boom" },
          { value: "ladder", label: "Ladder" },
          { value: "floor", label: "Floor" },
          { value: "other", label: "Other" },
        ]}
        value={position.kind}
        onChange={(kind) => kind && setKind(kind as typeof position.kind)}
      />
      <Group grow gap="xs">
        <LengthField
          label="Height"
          units={plan.page.units}
          value={position.z}
          disabled={readOnly}
          onCommit={(z) => set({ z }, "Set height")}
        />
        {(position.kind === "boom" || position.kind === "ladder") && (
          <LengthField
            label="Bottom height"
            units={plan.page.units}
            value={position.zBottom}
            disabled={readOnly}
            onCommit={(zBottom) => set({ zBottom }, "Set bottom height")}
          />
        )}
        <LengthField
          label="Width drawn"
          units={plan.page.units}
          min={0}
          max={5000}
          value={position.widthMm}
          disabled={readOnly}
          onCommit={(widthMm) =>
            widthMm !== null && set({ widthMm }, "Set width")
          }
        />
      </Group>
      <Select
        label="Name shown"
        size="xs"
        allowDeselect={false}
        disabled={readOnly}
        data={[
          { value: "start", label: "At the start" },
          { value: "end", label: "At the end" },
          { value: "both", label: "At both ends" },
          { value: "none", label: "Not shown" },
        ]}
        value={position.nameShown}
        onChange={(nameShown) =>
          nameShown &&
          set(
            { nameShown: nameShown as typeof position.nameShown },
            "Set name shown",
          )
        }
      />
      {position.nameShown !== "none" && (
        <>
          <Group grow gap="xs" align="flex-end">
            <NumberField
              label="Name size on paper"
              suffix=" mm"
              min={0.5}
              max={100}
              step={0.5}
              value={position.nameSizePaperMm}
              disabled={readOnly}
              onCommit={(nameSizePaperMm) =>
                nameSizePaperMm !== null &&
                set({ nameSizePaperMm }, "Set name size")
              }
            />
            <Chip.Group
              multiple
              value={[
                ...(position.nameBold ? ["bold"] : []),
                ...(position.nameItalic ? ["italic"] : []),
              ]}
              onChange={(style) =>
                set(
                  {
                    nameBold: style.includes("bold"),
                    nameItalic: style.includes("italic"),
                  },
                  "Set name style",
                )
              }
            >
              <Group gap={4} wrap="nowrap">
                <Chip size="xs" value="bold" disabled={readOnly}>
                  Bold
                </Chip>
                <Chip size="xs" value="italic" disabled={readOnly}>
                  Italic
                </Chip>
              </Group>
            </Chip.Group>
          </Group>
          <Switch
            size="xs"
            label="Write its height after its name"
            checked={position.heightShown}
            disabled={readOnly || position.z === null}
            onChange={(e) =>
              set({ heightShown: e.currentTarget.checked }, "Set height shown")
            }
          />
          <Text size="xs" c="dimmed">
            Drag the name on the drawing to move it clear of anything it's
            written over.
          </Text>
          {position.nameOffset && !readOnly && (
            <Button
              size="compact-xs"
              variant="default"
              onClick={() => set({ nameOffset: null }, "Put name back")}
            >
              Put the name back
            </Button>
          )}
        </>
      )}
      <LengthField
        label="Ruler marks every"
        units={plan.page.units}
        min={10}
        max={100000}
        value={position.rulerEveryMm}
        disabled={readOnly}
        onCommit={(rulerEveryMm) => set({ rulerEveryMm }, "Set ruler")}
      />
      <Select
        label="Units numbered from"
        size="xs"
        allowDeselect={false}
        disabled={readOnly}
        data={[
          { value: "start", label: "The start" },
          { value: "end", label: "The end" },
        ]}
        value={position.numberedFrom}
        onChange={(numberedFrom) =>
          numberedFrom &&
          set(
            { numberedFrom: numberedFrom as typeof position.numberedFrom },
            "Set numbering",
          )
        }
      />
      <Text size="xs" c="dimmed">
        {count === 1 ? "1 fixture on it." : `${count} fixtures on it.`}
      </Text>
      {count > 0 && !readOnly && (
        <Button
          size="compact-xs"
          variant="default"
          leftSection={<IconListNumbers size={14} />}
          onClick={() => onChange(renumberUnits(plan, [id]), "Number units")}
        >
          Number units along it
        </Button>
      )}
    </Section>
  );
}

function ShapeFields({
  plan,
  onChange,
  readOnly,
  ids,
}: InspectorProps & { ids: string[] }) {
  const chosen = new Set(ids);
  const shapes = plan.shapes.filter((s) => chosen.has(s.id));
  const first = shapes[0];
  const patch = (
    change: (shape: typeof first) => typeof first,
    label: string,
  ) =>
    onChange(
      {
        ...plan,
        shapes: plan.shapes.map((s) => (chosen.has(s.id) ? change(s) : s)),
      },
      label,
    );
  const dash =
    Object.entries(DASHES).find(
      ([, d]) => d.join() === first.stroke.dashPaperMm.join(),
    )?.[0] ?? null;
  const one = shapes.length === 1 ? first : null;
  return (
    <Section title="Shape">
      <Group grow gap="xs">
        <ColorInput
          label="Line"
          size="xs"
          disabled={readOnly}
          value={first.stroke.colour}
          onChangeEnd={(colour) =>
            patch(
              (s) => ({ ...s, stroke: { ...s.stroke, colour } }),
              "Set line colour",
            )
          }
        />
        <NumberField
          label="Weight"
          suffix=" mm"
          min={0}
          max={10}
          step={0.05}
          value={first.stroke.widthPaperMm}
          disabled={readOnly}
          onCommit={(widthPaperMm) =>
            widthPaperMm !== null &&
            patch(
              (s) => ({ ...s, stroke: { ...s.stroke, widthPaperMm } }),
              "Set line weight",
            )
          }
        />
      </Group>
      <Select
        label="Line style"
        size="xs"
        allowDeselect={false}
        placeholder="Custom"
        disabled={readOnly}
        data={Object.keys(DASHES).map((name) => ({
          value: name,
          label: name[0].toUpperCase() + name.slice(1),
        }))}
        value={dash}
        onChange={(name) =>
          name &&
          patch(
            (s) => ({
              ...s,
              stroke: { ...s.stroke, dashPaperMm: DASHES[name] },
            }),
            "Set line style",
          )
        }
      />
      <Group grow gap="xs">
        <ColorInput
          label="Fill"
          size="xs"
          placeholder="None"
          disabled={readOnly}
          value={first.fill ?? ""}
          onChangeEnd={(fill) =>
            patch((s) => ({ ...s, fill: fill || null }), "Set fill")
          }
        />
        <NumberField
          label="Opacity"
          suffix="%"
          min={0}
          max={100}
          value={Math.round(first.opacity * 100)}
          disabled={readOnly}
          onCommit={(percent) =>
            percent !== null &&
            patch((s) => ({ ...s, opacity: percent / 100 }), "Set opacity")
          }
        />
      </Group>
      {one?.kind === "rectangle" && (
        <Group grow gap="xs">
          <LengthField
            label="Width"
            units={plan.page.units}
            min={0}
            value={round(one.widthMm)}
            disabled={readOnly}
            onCommit={(widthMm) =>
              widthMm !== null &&
              patch(
                (s) => (s.kind === "rectangle" ? { ...s, widthMm } : s),
                "Set size",
              )
            }
          />
          <LengthField
            label="Height"
            units={plan.page.units}
            min={0}
            value={round(one.heightMm)}
            disabled={readOnly}
            onCommit={(heightMm) =>
              heightMm !== null &&
              patch(
                (s) => (s.kind === "rectangle" ? { ...s, heightMm } : s),
                "Set size",
              )
            }
          />
        </Group>
      )}
      {one?.kind === "ellipse" && (
        <Group grow gap="xs">
          <LengthField
            label="Width"
            units={plan.page.units}
            min={0}
            value={round(one.radiusXMm * 2)}
            disabled={readOnly}
            onCommit={(width) =>
              width !== null &&
              patch(
                (s) =>
                  s.kind === "ellipse" ? { ...s, radiusXMm: width / 2 } : s,
                "Set size",
              )
            }
          />
          <LengthField
            label="Height"
            units={plan.page.units}
            min={0}
            value={round(one.radiusYMm * 2)}
            disabled={readOnly}
            onCommit={(height) =>
              height !== null &&
              patch(
                (s) =>
                  s.kind === "ellipse" ? { ...s, radiusYMm: height / 2 } : s,
                "Set size",
              )
            }
          />
        </Group>
      )}
      {one && (one.kind === "rectangle" || one.kind === "ellipse") && (
        <NumberField
          label="Rotation"
          suffix="°"
          value={round(one.rotation)}
          disabled={readOnly}
          onCommit={(rotation) =>
            rotation !== null &&
            patch(
              (s) =>
                s.kind === "rectangle" || s.kind === "ellipse"
                  ? { ...s, rotation }
                  : s,
              "Rotate",
            )
          }
        />
      )}
      {one?.kind === "dimension" && (
        <>
          <Group grow gap="xs">
            <LengthField
              label="Line set off by"
              units={plan.page.units}
              value={one.offsetMm}
              disabled={readOnly}
              onCommit={(offsetMm) =>
                patch(
                  (s) =>
                    s.kind === "dimension"
                      ? { ...s, offsetMm: offsetMm ?? 0 }
                      : s,
                  "Set off dimension",
                )
              }
            />
            <NumberField
              label="Text size on paper"
              suffix=" mm"
              min={0.5}
              max={50}
              step={0.5}
              value={one.sizePaperMm}
              disabled={readOnly}
              onCommit={(sizePaperMm) =>
                sizePaperMm !== null &&
                patch(
                  (s) => (s.kind === "dimension" ? { ...s, sizePaperMm } : s),
                  "Set text size",
                )
              }
            />
          </Group>
          <Text size="xs" c="dimmed">
            {one.fromRef || one.toRef
              ? "An end fixed to something follows it. Drag an end away to free it."
              : "Drag an end onto a fixture, the end of a position or a corner to fix it there."}
          </Text>
        </>
      )}
      {one?.kind === "polyline" && (
        <>
          <Select
            label="Arrows"
            size="xs"
            allowDeselect={false}
            disabled={readOnly}
            data={[
              { value: "none", label: "None" },
              { value: "start", label: "At the start" },
              { value: "end", label: "At the end" },
              { value: "both", label: "At both ends" },
            ]}
            value={one.arrows}
            onChange={(arrows) =>
              arrows &&
              patch(
                (s) =>
                  s.kind === "polyline"
                    ? { ...s, arrows: arrows as typeof one.arrows }
                    : s,
                "Set arrows",
              )
            }
          />
        </>
      )}
      <Select
        label="Shown in"
        size="xs"
        allowDeselect={false}
        disabled={readOnly}
        data={SHOWN_IN}
        value={first.shownIn}
        onChange={(shownIn) =>
          shownIn &&
          patch(
            (s) => ({ ...s, shownIn: shownIn as typeof first.shownIn }),
            "Set layouts",
          )
        }
      />
    </Section>
  );
}

function NoteFields({
  plan,
  onChange,
  readOnly,
  ids,
}: InspectorProps & { ids: string[] }) {
  const chosen = new Set(ids);
  const notes = plan.notes.filter((n) => chosen.has(n.id));
  const first = notes[0];
  const set = (patch: Partial<typeof first>, label: string) =>
    onChange(
      {
        ...plan,
        notes: plan.notes.map((n) =>
          chosen.has(n.id) ? { ...n, ...patch } : n,
        ),
      },
      label,
    );
  return (
    <Section title="Note">
      {notes.length === 1 && (
        <TextField
          label="Text"
          multiline
          value={first.text}
          maxLength={2000}
          disabled={readOnly}
          onCommit={(text) => text.trim() && set({ text }, "Edit note")}
        />
      )}
      <Group grow gap="xs">
        <NumberField
          label="Size on paper"
          suffix=" mm"
          min={0.5}
          max={200}
          step={0.5}
          value={first.sizePaperMm}
          disabled={readOnly}
          onCommit={(sizePaperMm) =>
            sizePaperMm !== null && set({ sizePaperMm }, "Set text size")
          }
        />
        <ColorInput
          label="Colour"
          size="xs"
          disabled={readOnly}
          value={first.colour}
          onChangeEnd={(colour) => set({ colour }, "Set colour")}
        />
      </Group>
      <ColorInput
        label="Background"
        description="A filled box behind the text. Clear it for none."
        placeholder="None"
        size="xs"
        disabled={readOnly}
        value={first.background ?? ""}
        onChangeEnd={(background) =>
          set({ background: background || null }, "Set background")
        }
      />
      <Group gap="md">
        <Checkbox
          size="xs"
          label="Bold"
          checked={first.bold}
          disabled={readOnly}
          onChange={(e) => set({ bold: e.currentTarget.checked }, "Set bold")}
        />
        <Checkbox
          size="xs"
          label="Italic"
          checked={first.italic}
          disabled={readOnly}
          onChange={(e) =>
            set({ italic: e.currentTarget.checked }, "Set italic")
          }
        />
      </Group>
      <Group grow gap="xs">
        <Select
          label="Aligned"
          size="xs"
          allowDeselect={false}
          disabled={readOnly}
          data={[
            { value: "left", label: "Left" },
            { value: "centre", label: "Centre" },
            { value: "right", label: "Right" },
          ]}
          value={first.align}
          onChange={(align) =>
            align &&
            set({ align: align as typeof first.align }, "Set alignment")
          }
        />
        <NumberField
          label="Rotation"
          suffix="°"
          value={round(first.rotation)}
          disabled={readOnly}
          onCommit={(rotation) =>
            rotation !== null && set({ rotation }, "Rotate")
          }
        />
      </Group>
      <Select
        label="Shown in"
        size="xs"
        allowDeselect={false}
        disabled={readOnly}
        data={SHOWN_IN}
        value={first.shownIn}
        onChange={(shownIn) =>
          shownIn &&
          set({ shownIn: shownIn as typeof first.shownIn }, "Set layouts")
        }
      />
    </Section>
  );
}

function BackdropFields({
  plan,
  onChange,
  onScaleBackdrop,
  readOnly,
  id,
}: InspectorProps & { id: string }) {
  const backdrop = plan.backdrops.find((b) => b.id === id)!;
  const set = (patch: Partial<typeof backdrop>, label: string) =>
    onChange(
      {
        ...plan,
        backdrops: plan.backdrops.map((b) =>
          b.id === id ? { ...b, ...patch } : b,
        ),
      },
      label,
    );
  return (
    <Section title="Backdrop">
      <LengthField
        label="Width"
        units={plan.page.units}
        min={1}
        value={round(backdrop.widthMm)}
        disabled={readOnly}
        onCommit={(widthMm) =>
          widthMm &&
          set(
            {
              widthMm,
              // The picture keeps its shape.
              heightMm: (backdrop.heightMm * widthMm) / backdrop.widthMm,
            },
            "Set size",
          )
        }
      />
      {!readOnly && (
        <Button
          size="xs"
          variant="default"
          leftSection={<IconRuler2 size={16} />}
          onClick={() => onScaleBackdrop(id)}
        >
          Set scale from two points
        </Button>
      )}
      <Group grow gap="xs">
        <NumberField
          label="Opacity"
          suffix="%"
          min={0}
          max={100}
          value={Math.round(backdrop.opacity * 100)}
          disabled={readOnly}
          onCommit={(percent) =>
            percent !== null && set({ opacity: percent / 100 }, "Set opacity")
          }
        />
        <NumberField
          label="Rotation"
          suffix="°"
          value={round(backdrop.rotation)}
          disabled={readOnly}
          onCommit={(rotation) =>
            rotation !== null && set({ rotation }, "Rotate")
          }
        />
      </Group>
      <Select
        label="Shown in"
        size="xs"
        allowDeselect={false}
        disabled={readOnly}
        data={SHOWN_IN}
        value={backdrop.shownIn}
        onChange={(shownIn) =>
          shownIn &&
          set({ shownIn: shownIn as typeof backdrop.shownIn }, "Set layouts")
        }
      />
    </Section>
  );
}
