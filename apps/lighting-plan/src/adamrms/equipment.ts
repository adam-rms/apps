// What a plan needs from the organisation's stock, worked out from the plan alone. Nothing here
// talks to AdamRMS: calls.ts fetches what these functions are given.
import type { FixtureType, PlanDocument } from "../model";

/** One asset type the plan uses, and how many of it. */
export interface EquipmentRow {
  assetTypeUuid: string;
  /** The plan's fixture types that are this asset type. Usually one. */
  fixtureTypeIds: string[];
  /** The first of those fixture types' names, until the asset type's own name is known. */
  name: string;
  /** Fixtures of it on the plan, spares and unused ones included. The venue's own are left out. */
  needed: number;
}

export interface Equipment {
  rows: EquipmentRow[];
  /** Fixture types in use with no asset type chosen, so nothing can be checked or added for them. */
  unlinked: { fixtureTypeId: string; name: string; needed: number }[];
}

/**
 * Counts the plan's fixtures by the asset type their fixture type is. Fixtures that are the
 * venue's own, such as its house rig, aren't counted: the project doesn't have to bring them.
 */
export function equipmentNeeded(plan: PlanDocument): Equipment {
  const counts = new Map<string, number>();
  for (const fixture of plan.fixtures)
    if (!fixture.venueOwned)
      counts.set(fixture.typeId, (counts.get(fixture.typeId) ?? 0) + 1);

  const rows = new Map<string, EquipmentRow>();
  const unlinked: Equipment["unlinked"] = [];
  for (const type of plan.fixtureTypes) {
    const needed = counts.get(type.id) ?? 0;
    if (!needed) continue;
    if (!type.assetTypeUuid) {
      unlinked.push({ fixtureTypeId: type.id, name: type.name, needed });
      continue;
    }
    const row = rows.get(type.assetTypeUuid);
    if (row) {
      row.fixtureTypeIds.push(type.id);
      row.needed += needed;
    } else
      rows.set(type.assetTypeUuid, {
        assetTypeUuid: type.assetTypeUuid,
        fixtureTypeIds: [type.id],
        name: type.name,
        needed,
      });
  }
  return { rows: [...rows.values()], unlinked };
}

/** What AdamRMS says about one asset type's stock over the project's dates. */
export interface AssetTypeAvailability {
  assetTypeUUID: string;
  name: string;
  /** Everything in stock. */
  total: number;
  /** Not booked on another confirmed project or blocked, leaving out this project's own lines. */
  available: number;
  /** Blocked by maintenance or an overdue inspection. */
  blocked: number;
  /** On provisional projects over the same dates. Not taken off `available`. */
  held: number;
}

/** A line on the project, as far as the plan cares. */
export interface ProjectLine {
  assetTypeUUID: string | null;
  quantity: number;
}

/** An equipment row beside the organisation's stock and what the project already has. */
export interface StockRow extends EquipmentRow {
  /** False if AdamRMS no longer has the asset type, such as after it was deleted. */
  found: boolean;
  total: number;
  available: number;
  blocked: number;
  held: number;
  /** How many the plan needs beyond what's free. */
  short: number;
  /** Already on the project's lines. */
  onProject: number;
  /** How many more the project needs to match the plan. Never negative. */
  toAdd: number;
}

/** Sets what the plan needs beside what's free and what's already on the project. */
export function compareWithStock(
  equipment: Equipment,
  availability: AssetTypeAvailability[],
  lines: ProjectLine[],
): StockRow[] {
  const stock = new Map(availability.map((a) => [a.assetTypeUUID, a]));
  const onProject = new Map<string, number>();
  for (const line of lines)
    if (line.assetTypeUUID)
      onProject.set(
        line.assetTypeUUID,
        (onProject.get(line.assetTypeUUID) ?? 0) + line.quantity,
      );
  return equipment.rows.map((row) => {
    const found = stock.get(row.assetTypeUuid);
    const has = onProject.get(row.assetTypeUuid) ?? 0;
    return {
      ...row,
      name: found?.name ?? row.name,
      found: !!found,
      total: found?.total ?? 0,
      available: found?.available ?? 0,
      blocked: found?.blocked ?? 0,
      held: found?.held ?? 0,
      short: found ? Math.max(0, row.needed - found.available) : 0,
      onProject: has,
      toAdd: found ? Math.max(0, row.needed - has) : 0,
    };
  });
}

/** An asset type, as far as a fixture type is made from one. */
export interface AssetTypeOption {
  uuid: string;
  name: string;
  categoryName: string | null;
  manufacturerName: string | null;
  /** Mass of one, in milligrams. */
  massMg: number | null;
  thumbnailUUID: string | null;
}

/**
 * What choosing an asset type sets on a fixture type: the link, and the manufacturer and weight
 * where the fixture type has none of its own. The plan keeps its own copy, so it still opens and
 * prints if the asset type later goes.
 */
export function linkAssetType(
  type: FixtureType,
  assetType: AssetTypeOption | null,
): FixtureType {
  if (!assetType) return { ...type, assetTypeUuid: null };
  return {
    ...type,
    assetTypeUuid: assetType.uuid,
    manufacturer: type.manufacturer || (assetType.manufacturerName ?? ""),
    weightKg:
      type.weightKg ??
      (assetType.massMg === null ? null : assetType.massMg / 1_000_000),
  };
}

/**
 * An asset type's name with its maker in front, unless the name starts with the maker already,
 * as "ETC Source Four" does.
 */
export function assetTypeLabel({
  name,
  manufacturerName,
}: Pick<AssetTypeOption, "name" | "manufacturerName">): string {
  return manufacturerName &&
    !name.toLowerCase().startsWith(manufacturerName.toLowerCase())
    ? `${manufacturerName} ${name}`
    : name;
}
