import { memo, useMemo, useRef, useState } from "react";
import {
  Button,
  Checkbox,
  Group,
  Menu,
  Modal,
  NumberInput,
  Popover,
  ScrollArea,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconArrowDown,
  IconArrowUp,
  IconColumns,
  IconEdit,
  IconHash,
  IconListNumbers,
  IconSearch,
} from "@tabler/icons-react";
import type { PlanDocument } from "../model";
import {
  fillSequence,
  orderForSequence,
  renumberUnits,
  setFixtureField,
  type EditResult,
  type Sequence,
  type SequenceOrder,
} from "./edits";
import {
  CELL_COLUMNS,
  cellCount,
  customColumn,
  planColumns,
  planRows,
  sortRows,
  type Column,
  type ColumnKey,
  type Row,
} from "./rows";

const DEFAULT_COLUMNS: ColumnKey[] = [
  "position",
  "unit",
  "type",
  "purpose",
  "channel",
  "dimmer",
  "address",
  "mode",
  "circuit",
  "colour",
  "gobo",
  "notes",
  "inUse",
];

interface Props {
  plan: PlanDocument;
  onChange: (plan: PlanDocument, label: string) => void;
  selectedIds: string[];
  onSelect: (fixtureIds: string[]) => void;
  readOnly: boolean;
  selectedOnly: boolean;
  onSelectedOnly: (selectedOnly: boolean) => void;
}

const count = (n: number) => (n === 1 ? "1 fixture" : `${n} fixtures`);

/** Every fixture as a row. A cell is changed by choosing it and typing. */
export function FixtureTable({
  plan,
  onChange,
  selectedIds,
  onSelect,
  readOnly,
  selectedOnly,
  onSelectedOnly,
}: Props) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: ColumnKey; descending: boolean }>({
    key: "position",
    descending: false,
  });
  const [shown, setShown] = useState(DEFAULT_COLUMNS);
  const [added, setAdded] = useState<string[]>([]);
  const [newColumn, setNewColumn] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"sequence" | "units" | null>(null);

  const allColumns = useMemo(() => {
    const columns = planColumns(plan);
    for (const name of added)
      if (!columns.some((column) => column.label === name))
        columns.push(customColumn(name));
    return columns;
  }, [plan, added]);
  const columns = useMemo(
    () => allColumns.filter((column) => shown.includes(column.key)),
    [allColumns, shown],
  );

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const rows = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const matching = planRows(plan).filter((row) => {
      if (selectedOnly && !selected.has(row.fixture.id)) return false;
      if (words.length === 0) return true;
      const text = allColumns
        .map((column) => column.value(row))
        .join("\n")
        .toLowerCase();
      return words.every((word) => text.includes(word));
    });
    const sorted = sortRows(
      matching,
      [sort.key, ...(sort.key === "position" ? ["unit"] : [])],
      allColumns,
    );
    return sort.descending ? sorted.reverse() : sorted;
  }, [plan, search, sort, selectedOnly, selected, allColumns]);

  // The newest plan and handlers, for rows that are only redrawn when their own fixture changes.
  const latest = useRef({ plan, onChange, selectedIds, onSelect, rows });
  latest.current = { plan, onChange, selectedIds, onSelect, rows };

  const apply = (result: EditResult, label: string) => {
    if (result.ok) latest.current.onChange(result.plan, label);
    else notifications.show({ color: "red", message: result.message });
    return result.ok;
  };
  const actions = useRef({
    commit: (id: string, column: Column, value: string) =>
      apply(
        setFixtureField(latest.current.plan, [id], column.key, value),
        `Set ${column.label.toLowerCase()}`,
      ),
    toggle: (id: string, on: boolean) => {
      const ids = latest.current.selectedIds.filter((other) => other !== id);
      latest.current.onSelect(on ? [...ids, id] : ids);
    },
    edit: setEditing,
    /** Moves to the same column in the row below, as Enter does in a spreadsheet. */
    below: (id: string, key: ColumnKey) => {
      const { rows } = latest.current;
      const next = rows[rows.findIndex((row) => row.fixture.id === id) + 1];
      setEditing(next ? `${next.fixture.id}\n${key}` : null);
    },
  }).current;

  const shownIds = rows.map((row) => row.fixture.id);
  const allSelected =
    shownIds.length > 0 && shownIds.every((id) => selected.has(id));
  const positions = useMemo(
    () => plan.positions.map(({ id, name }) => ({ value: id, label: name })),
    [plan.positions],
  );
  const types = useMemo(
    () => plan.fixtureTypes.map(({ id, name }) => ({ value: id, label: name })),
    [plan.fixtureTypes],
  );

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Group>
          <TextInput
            placeholder="Search fixtures…"
            aria-label="Search fixtures"
            leftSection={<IconSearch size={16} />}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            w={240}
          />
          <Switch
            label="Selected only"
            checked={selectedOnly}
            onChange={(event) => onSelectedOnly(event.currentTarget.checked)}
          />
          <Text size="sm" c="dimmed">
            {count(rows.length)}
            {selectedIds.length > 0 && `, ${selectedIds.length} selected`}
          </Text>
        </Group>
        <Group>
          {!readOnly && (
            <>
              <SetField
                columns={allColumns.filter(
                  (column) => column.editable && column.key !== "inUse",
                )}
                selectedCount={selectedIds.length}
                onSet={(column, value) =>
                  apply(
                    setFixtureField(plan, selectedIds, column.key, value),
                    `Set ${column.label.toLowerCase()} on ${count(selectedIds.length)}`,
                  )
                }
              />
              <Button
                variant="default"
                leftSection={<IconHash size={16} />}
                disabled={selectedIds.length === 0}
                onClick={() => setDialog("sequence")}
              >
                Fill in sequence
              </Button>
              <Button
                variant="default"
                leftSection={<IconListNumbers size={16} />}
                disabled={plan.positions.length === 0}
                onClick={() => setDialog("units")}
              >
                Renumber units
              </Button>
            </>
          )}
          <Menu closeOnItemClick={false} position="bottom-end">
            <Menu.Target>
              <Button variant="default" leftSection={<IconColumns size={16} />}>
                Columns
              </Button>
            </Menu.Target>
            <Menu.Dropdown mah={420} style={{ overflowY: "auto" }}>
              {allColumns.map((column) => (
                <Menu.Item key={column.key} component="div">
                  <Checkbox
                    label={column.label}
                    checked={shown.includes(column.key)}
                    onChange={(event) =>
                      setShown(
                        event.currentTarget.checked
                          ? [...shown, column.key]
                          : shown.filter((key) => key !== column.key),
                      )
                    }
                  />
                </Menu.Item>
              ))}
              {!readOnly && (
                <>
                  <Menu.Divider />
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      const name = newColumn.trim().slice(0, 100);
                      if (!name) return;
                      setAdded([...added, name]);
                      setShown([...shown, customColumn(name).key]);
                      setNewColumn("");
                    }}
                  >
                    <Group gap="xs" p="xs" wrap="nowrap">
                      <TextInput
                        size="xs"
                        aria-label="Name of a new column"
                        placeholder="For example: Cable length"
                        value={newColumn}
                        onChange={(event) =>
                          setNewColumn(event.currentTarget.value)
                        }
                      />
                      <Button size="xs" type="submit" variant="default">
                        Add column
                      </Button>
                    </Group>
                  </form>
                </>
              )}
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>

      {plan.fixtures.length === 0 ? (
        <Text c="dimmed">
          No fixtures yet. Each fixture placed on the plan gets a row here.
        </Text>
      ) : (
        <ScrollArea.Autosize mah="70vh" type="auto">
          <Table
            stickyHeader
            striped
            withColumnBorders
            verticalSpacing={2}
            fz="sm"
            style={{ whiteSpace: "nowrap" }}
          >
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={32}>
                  <Checkbox
                    aria-label="Select every fixture shown"
                    checked={allSelected}
                    indeterminate={!allSelected && selectedIds.length > 0}
                    onChange={() => onSelect(allSelected ? [] : shownIds)}
                  />
                </Table.Th>
                {columns.map((column) => (
                  <Table.Th
                    key={column.key}
                    aria-sort={
                      sort.key !== column.key
                        ? undefined
                        : sort.descending
                          ? "descending"
                          : "ascending"
                    }
                  >
                    <UnstyledButton
                      fw={700}
                      fz="sm"
                      onClick={() =>
                        setSort({
                          key: column.key,
                          descending:
                            sort.key === column.key && !sort.descending,
                        })
                      }
                    >
                      <Group gap={4} wrap="nowrap">
                        {column.label}
                        {sort.key === column.key &&
                          (sort.descending ? (
                            <IconArrowDown size={14} />
                          ) : (
                            <IconArrowUp size={14} />
                          ))}
                      </Group>
                    </UnstyledButton>
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((row) => (
                <FixtureRow
                  key={row.fixture.id}
                  row={row}
                  columns={columns}
                  selected={selected.has(row.fixture.id)}
                  editing={
                    editing?.startsWith(`${row.fixture.id}\n`)
                      ? editing.slice(row.fixture.id.length + 1)
                      : null
                  }
                  readOnly={readOnly}
                  positions={positions}
                  types={types}
                  actions={actions}
                />
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea.Autosize>
      )}

      <SequenceDialog
        opened={dialog === "sequence"}
        onClose={() => setDialog(null)}
        selectedCount={selectedIds.length}
        onFill={(sequence, order) =>
          apply(
            fillSequence(
              plan,
              orderForSequence(plan, selectedIds, order),
              sequence,
            ),
            `Fill ${sequence.field} in sequence`,
          )
        }
      />
      <UnitsDialog
        opened={dialog === "units"}
        onClose={() => setDialog(null)}
        plan={plan}
        selectedIds={selectedIds}
        onRenumber={(positionIds, continuous) =>
          onChange(
            renumberUnits(plan, positionIds, continuous),
            "Renumber units",
          )
        }
      />
    </Stack>
  );
}

type Options = { value: string; label: string }[];

interface RowProps {
  row: Row;
  columns: Column[];
  selected: boolean;
  /** The key of the column being edited in this row, if one is. */
  editing: ColumnKey | null;
  readOnly: boolean;
  positions: Options;
  types: Options;
  actions: {
    commit: (id: string, column: Column, value: string) => boolean;
    toggle: (id: string, on: boolean) => void;
    edit: (cell: string | null) => void;
    below: (id: string, key: ColumnKey) => void;
  };
}

const FixtureRow = memo(function FixtureRow({
  row,
  columns,
  selected,
  editing,
  readOnly,
  positions,
  types,
  actions,
}: RowProps) {
  const { fixture } = row;
  return (
    <Table.Tr
      bg={selected ? "var(--mantine-primary-color-light)" : undefined}
      c={fixture.inUse ? undefined : "dimmed"}
    >
      <Table.Td>
        <Checkbox
          aria-label="Select fixture"
          checked={selected}
          onChange={(event) =>
            actions.toggle(fixture.id, event.currentTarget.checked)
          }
        />
      </Table.Td>
      {columns.map((column) => {
        if (column.key === "inUse")
          return (
            <Table.Td key={column.key}>
              <Checkbox
                aria-label="In use"
                checked={fixture.inUse}
                disabled={readOnly}
                onChange={(event) =>
                  actions.commit(
                    fixture.id,
                    column,
                    event.currentTarget.checked ? "yes" : "spare",
                  )
                }
              />
            </Table.Td>
          );
        // A fixture with several cells shows them all in one cell here, such as channels
        // "11-14". Each is changed in the fixture's details, not typed over as one.
        if (cellCount(row) > 1 && CELL_COLUMNS.includes(column.key))
          return <Table.Td key={column.key}>{column.value(row)}</Table.Td>;
        if (readOnly || !column.editable)
          return <Table.Td key={column.key}>{column.value(row)}</Table.Td>;
        const cell = `${fixture.id}\n${column.key}`;
        if (editing !== column.key)
          return (
            // Focus starts the edit, so Tab walks along the row from cell to cell.
            <Table.Td
              key={column.key}
              tabIndex={0}
              onFocus={() => actions.edit(cell)}
              style={{ cursor: "text", minWidth: 48, height: 30 }}
            >
              {column.value(row)}
            </Table.Td>
          );
        const options =
          column.key === "position"
            ? [{ value: "", label: "No position" }, ...positions]
            : column.key === "type"
              ? types
              : null;
        return (
          <Table.Td key={column.key} p={0}>
            <CellEditor
              label={column.label}
              initial={
                column.key === "position"
                  ? (fixture.positionId ?? "")
                  : column.key === "type"
                    ? fixture.typeId
                    : column.value(row)
              }
              options={options}
              onDone={(value, then) => {
                if (value !== null) actions.commit(fixture.id, column, value);
                if (then === "below") actions.below(fixture.id, column.key);
                else actions.edit(null);
              }}
            />
          </Table.Td>
        );
      })}
    </Table.Tr>
  );
});

/**
 * The box a cell becomes while it's being changed. Enter keeps the change and moves down, Tab
 * keeps it and moves along, and Escape leaves the cell as it was.
 */
function CellEditor({
  label,
  initial,
  options,
  onDone,
}: {
  label: string;
  initial: string;
  options: Options | null;
  /** `value` is null when nothing changed. */
  onDone: (value: string | null, then: "below" | "stay") => void;
}) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (next: string | null, then: "below" | "stay") => {
    if (done.current) return;
    done.current = true;
    onDone(next === initial ? null : next, then);
  };
  const style = {
    width: "100%",
    height: 30,
    font: "inherit",
    color: "inherit",
    background: "var(--mantine-color-body)",
    border: 0,
    outline: "2px solid var(--mantine-primary-color-filled)",
    padding: "0 6px",
  };
  if (options)
    return (
      <select
        autoFocus
        aria-label={label}
        value={value}
        style={style}
        onChange={(event) => finish(event.currentTarget.value, "stay")}
        onBlur={() => finish(null, "stay")}
        onKeyDown={(event) => event.key === "Escape" && finish(null, "stay")}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  return (
    <input
      autoFocus
      aria-label={label}
      value={value}
      style={style}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setValue(event.currentTarget.value)}
      onBlur={() => finish(value, "stay")}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish(value, "below");
        if (event.key === "Escape") finish(null, "stay");
      }}
    />
  );
}

/** Sets one column on every selected fixture. */
function SetField({
  columns,
  selectedCount,
  onSet,
}: {
  columns: Column[];
  selectedCount: number;
  onSet: (column: Column, value: string) => boolean;
}) {
  const [opened, setOpened] = useState(false);
  const [key, setKey] = useState<string | null>("colour");
  const [value, setValue] = useState("");
  const column = columns.find((column) => column.key === key);
  return (
    <Popover opened={opened} onChange={setOpened} trapFocus position="bottom">
      <Popover.Target>
        <Button
          variant="default"
          leftSection={<IconEdit size={16} />}
          disabled={selectedCount === 0}
          onClick={() => setOpened(!opened)}
        >
          Set a field
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (column && onSet(column, value)) setOpened(false);
          }}
        >
          <Stack gap="xs" w={260}>
            <Select
              label="Field"
              data={columns.map((column) => ({
                value: column.key,
                label: column.label,
              }))}
              value={key}
              onChange={setKey}
              allowDeselect={false}
              comboboxProps={{ withinPortal: false }}
            />
            <TextInput
              label="Value"
              description="Leave it empty to clear the field."
              value={value}
              onChange={(event) => setValue(event.currentTarget.value)}
            />
            <Button type="submit">Set on {count(selectedCount)}</Button>
          </Stack>
        </form>
      </Popover.Dropdown>
    </Popover>
  );
}

const SEQUENCE_FIELDS = [
  { value: "channel", label: "Channel" },
  { value: "address", label: "Address" },
  { value: "dimmer", label: "Dimmer" },
  { value: "circuit", label: "Circuit" },
  { value: "unit", label: "Unit" },
];

function SequenceDialog({
  opened,
  onClose,
  selectedCount,
  onFill,
}: {
  opened: boolean;
  onClose: () => void;
  selectedCount: number;
  onFill: (sequence: Sequence, order: SequenceOrder) => boolean;
}) {
  const [field, setField] = useState<Sequence["field"]>("channel");
  const [order, setOrder] = useState<SequenceOrder>("position");
  const [start, setStart] = useState<string | number>(1);
  const [step, setStep] = useState<string | number>(1);
  const [universe, setUniverse] = useState<string | number>(1);
  return (
    <Modal opened={opened} onClose={onClose} title="Fill in sequence">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const sequence: Sequence =
            field === "address"
              ? { field, universe: Number(universe), start: Number(start) }
              : { field, start: Number(start), step: Number(step) };
          if (onFill(sequence, order)) onClose();
        }}
      >
        <Stack>
          <Select
            label="Field"
            data={SEQUENCE_FIELDS}
            value={field}
            onChange={(value) => setField(value as Sequence["field"])}
            allowDeselect={false}
          />
          <Select
            label="In order of"
            data={[
              { value: "position", label: "Position, then unit" },
              { value: "channel", label: "Channel" },
              { value: "plan", label: "When each was added to the plan" },
            ]}
            value={order}
            onChange={(value) => setOrder(value as SequenceOrder)}
            allowDeselect={false}
          />
          {field === "address" && (
            <NumberInput
              label="Universe"
              min={1}
              max={32768}
              allowDecimal={false}
              value={universe}
              onChange={setUniverse}
            />
          )}
          <NumberInput
            label="Start from"
            min={field === "address" ? 1 : undefined}
            max={field === "address" ? 512 : undefined}
            allowDecimal={false}
            value={start}
            onChange={setStart}
          />
          {field === "address" ? (
            <Text size="sm" c="dimmed">
              Each fixture starts where the last one's addresses end, so a
              16-address fixture at 101 puts the next at 117. A fixture that
              doesn't fit below 512 starts the next universe.
            </Text>
          ) : (
            <NumberInput
              label="Step"
              description="For example: 2 numbers 1, 3, 5."
              allowDecimal={false}
              value={step}
              onChange={setStep}
            />
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Fill {count(selectedCount)}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function UnitsDialog({
  opened,
  onClose,
  plan,
  selectedIds,
  onRenumber,
}: {
  opened: boolean;
  onClose: () => void;
  plan: PlanDocument;
  selectedIds: string[];
  onRenumber: (positionIds: string[], continuous: boolean) => void;
}) {
  const [continuous, setContinuous] = useState(false);
  // The positions the selected fixtures hang on, in the plan's order, or every position.
  const selected = new Set(selectedIds);
  const chosen = new Set(
    plan.fixtures
      .filter((fixture) => selected.has(fixture.id))
      .map((fixture) => fixture.positionId),
  );
  const positions = plan.positions.filter(
    (position) => chosen.size === 0 || chosen.has(position.id),
  );
  return (
    <Modal opened={opened} onClose={onClose} title="Renumber units">
      <Stack>
        <Text size="sm">
          {chosen.size === 0
            ? "Every position is renumbered."
            : `Renumbers ${positions.map((position) => position.name).join(", ") || "nothing: the selected fixtures are on no position"}.`}{" "}
          Units count from 1 along each position, from the end it numbers from.
          Unit numbers typed by hand on these positions are replaced.
        </Text>
        <Checkbox
          label="Carry the count on from one position to the next"
          checked={continuous}
          onChange={(event) => setContinuous(event.currentTarget.checked)}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={positions.length === 0}
            onClick={() => {
              onRenumber(
                positions.map((position) => position.id),
                continuous,
              );
              onClose();
            }}
          >
            Renumber units
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
