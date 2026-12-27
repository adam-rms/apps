// Checks on a plan's numbering and patch: what would trip someone up at the fit-up.
import type { PlanDocument } from "../model";
import {
  cellRows,
  footprint,
  planRows,
  rowWeight,
  tally,
  universeOf,
  type Row,
} from "./rows";

export interface Issue {
  kind:
    | "DUPLICATE_CHANNEL"
    | "ADDRESS_OVERLAP"
    | "OVER_512"
    | "NO_CHANNEL"
    | "NO_ADDRESS"
    | "NO_MODE"
    | "NO_UNIT"
    | "DUPLICATE_UNIT"
    | "NO_POSITION"
    | "NO_TYPE"
    | "OVER_LOAD"
    | "WEIGHT_UNKNOWN"
    | "TEXT_TOO_SMALL"
    | "TEXT_OVERLAP"
    | "TEXT_OFF_SHEET"
    | "FIXTURES_OVERLAP"
    | "FIXTURES_TOO_CLOSE";
  /** A problem stops the rig working as drawn. A warning is worth a look, and may be meant. */
  level: "problem" | "warning";
  message: string;
  /** What to look at: fixtures, and for a check on the drawing also positions and notes. */
  fixtureIds: string[];
  /** True for a check on how the drawing reads, which is looked at on the plan, not in the table. */
  onPlan?: boolean;
}

const where = ({ fixture, position, type, cell }: Row) =>
  [
    position
      ? `${position.name}${fixture.unit ? ` unit ${fixture.unit}` : ""}`
      : "",
    type?.name ?? "",
    cell === null ? "" : `cell ${cell}`,
  ]
    .filter(Boolean)
    .join(", ") || "A fixture";

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  return groups;
}

/** The most overlapping pairs listed one by one for a universe. */
const MOST_OVERLAPS = 20;

export function checkPlan(plan: PlanDocument): Issue[] {
  const issues: Issue[] = [];
  const rows = planRows(plan);
  const used = rows.filter((row) => row.fixture.inUse);
  // Channels and addresses are checked for each cell of a fixture with several.
  const cells = cellRows(plan).filter((row) => row.fixture.inUse);
  const ids = (rows: Row[]) => [...new Set(rows.map((row) => row.fixture.id))];

  // Fixtures sharing a channel are often meant, such as a pair, so it's only a warning. It says
  // when their types differ, which rarely is.
  for (const [channel, sharing] of groupBy(
    cells.filter((row) => row.fixture.channel),
    (row) => row.fixture.channel,
  )) {
    if (sharing.length < 2) continue;
    const mixed = new Set(sharing.map((row) => row.fixture.typeId)).size > 1;
    issues.push({
      kind: "DUPLICATE_CHANNEL",
      level: "warning",
      message: `Channel ${channel} is used ${sharing.length} times${mixed ? " of different types" : ""}.`,
      fixtureIds: ids(sharing),
    });
  }

  // Addresses. Fixtures that share a channel and start at the same address are one patch.
  const addressed = cells
    .filter((row) => row.fixture.address !== null)
    .map((row) => ({
      row,
      universe: universeOf(row.fixture),
      first: row.fixture.address!,
      last: row.fixture.address! + footprint(row) - 1,
    }));
  for (const { row, universe, first, last } of addressed)
    if (last > 512)
      issues.push({
        kind: "OVER_512",
        level: "problem",
        message: `${where(row)} runs from ${universe}/${first} to ${last}, past the end of universe ${universe}.`,
        fixtureIds: [row.fixture.id],
      });
  for (const [universe, inUniverse] of groupBy(addressed, (a) =>
    String(a.universe),
  )) {
    const sorted = [...inUniverse].sort((a, b) => a.first - b.first);
    // A run of fixtures left on one address overlaps in every pair. The first few pairs are
    // listed, and the rest are counted, so the list stays one someone can read.
    let listed = 0;
    let more = 0;
    const others = new Set<string>();
    for (let i = 0; i < sorted.length; i++)
      for (let j = i + 1; j < sorted.length; j++) {
        const [a, b] = [sorted[i], sorted[j]];
        if (b.first > a.last) break;
        const samePatch =
          a.first === b.first &&
          a.last === b.last &&
          a.row.fixture.channel !== "" &&
          a.row.fixture.channel === b.row.fixture.channel;
        // Cells of one fixture in a mode that runs them as one share its addresses.
        const oneFixture =
          a.row.fixture.id === b.row.fixture.id &&
          a.first === b.first &&
          a.last === b.last;
        if (samePatch || oneFixture) continue;
        if (listed >= MOST_OVERLAPS) {
          more++;
          others.add(a.row.fixture.id).add(b.row.fixture.id);
          continue;
        }
        listed++;
        issues.push({
          kind: "ADDRESS_OVERLAP",
          level: "problem",
          message: `Addresses overlap in universe ${universe}: ${where(a.row)} (${a.first} to ${a.last}) and ${where(b.row)} (${b.first} to ${b.last}).`,
          fixtureIds: ids([a.row, b.row]),
        });
      }
    if (more)
      issues.push({
        kind: "ADDRESS_OVERLAP",
        level: "problem",
        message: `${more} more ${more === 1 ? "pair" : "pairs"} of fixtures overlap in universe ${universe}.`,
        fixtureIds: [...others],
      });
  }

  const missing = (
    kind: Issue["kind"],
    level: Issue["level"],
    lacking: Row[],
    message: (count: number) => string,
  ) => {
    if (lacking.length)
      issues.push({
        kind,
        level,
        message: message(ids(lacking).length),
        fixtureIds: ids(lacking),
      });
  };
  const fixtures = (count: number) =>
    count === 1 ? "1 fixture has" : `${count} fixtures have`;

  missing(
    "NO_TYPE",
    "problem",
    rows.filter((row) => !row.type),
    (count) => `${fixtures(count)} no fixture type.`,
  );
  missing(
    "NO_CHANNEL",
    "warning",
    cells.filter((row) => !row.fixture.channel),
    (count) => `${fixtures(count)} no channel.`,
  );
  missing(
    "NO_ADDRESS",
    "warning",
    cells.filter((row) => row.fixture.address === null && !row.fixture.dimmer),
    (count) => `${fixtures(count)} no address or dimmer.`,
  );
  missing(
    "NO_MODE",
    "warning",
    used.filter(
      ({ fixture, type }) =>
        (type?.modes.length ?? 0) > 1 &&
        !type!.modes.some((mode) => mode.name === fixture.mode),
    ),
    (count) =>
      `${fixtures(count)} no mode chosen, so the addresses each takes aren't known.`,
  );
  missing(
    "NO_POSITION",
    "warning",
    rows.filter((row) => !row.position),
    (count) => `${fixtures(count)} no position.`,
  );
  missing(
    "NO_UNIT",
    "warning",
    rows.filter((row) => row.position && !row.fixture.unit),
    (count) => `${fixtures(count)} no unit number.`,
  );

  for (const sharing of groupBy(
    rows.filter((row) => row.position && row.fixture.unit),
    (row) => `${row.position!.id}\n${row.fixture.unit}`,
  ).values())
    if (sharing.length > 1)
      issues.push({
        kind: "DUPLICATE_UNIT",
        level: "warning",
        message: `${sharing[0].position!.name} has ${sharing.length} fixtures numbered unit ${sharing[0].fixture.unit}.`,
        fixtureIds: ids(sharing),
      });

  for (const position of plan.positions) {
    if (position.safeWorkingLoadKg === null) continue;
    const hung = rows.filter((row) => row.position === position);
    // A fixture with no weight is never counted as weighing nothing. The known weight alone can
    // be over the load. Under it, the position can't be checked until every fixture has a weight.
    const weight = tally(hung, rowWeight);
    const unweighed = `${weight.unknown} ${weight.unknown === 1 ? "fixture on it has" : "fixtures on it have"} no weight`;
    if (weight.known > position.safeWorkingLoadKg)
      issues.push({
        kind: "OVER_LOAD",
        level: "problem",
        message: weight.unknown
          ? `${position.name} carries at least ${weight.known} kg of fixtures, and ${unweighed}. Its safe working load is ${position.safeWorkingLoadKg} kg.`
          : `${position.name} carries ${weight.known} kg of fixtures. Its safe working load is ${position.safeWorkingLoadKg} kg.`,
        fixtureIds: ids(hung),
      });
    else if (weight.unknown)
      issues.push({
        kind: "WEIGHT_UNKNOWN",
        level: "problem",
        message: `${position.name} can't be checked against its safe working load of ${position.safeWorkingLoadKg} kg: ${unweighed}. The rest weigh ${weight.known} kg. Give each fixture type a weight.`,
        fixtureIds: ids(hung.filter((row) => rowWeight(row) === null)),
      });
  }

  return issues.sort(
    (a, b) => Number(a.level === "warning") - Number(b.level === "warning"),
  );
}

export const round = (value: number) => Math.round(value * 10) / 10;
