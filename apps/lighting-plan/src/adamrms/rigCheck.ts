// The rig check: working along a position, saying which asset each fixture on it is. Pure: the
// panel does the scanning and looks assets up, and these functions say what a scan means.
import type { Fixture, PlanDocument, Position } from "../model";
import { project } from "../canvas/geometry";

/** An asset found by its asset ID. */
export interface ScannedAsset {
  uuid: string;
  primaryID: string;
  assetTypeUUID: string;
  assetTypeName: string;
}

/** A position to check, with its fixtures in the order they hang. */
export interface RigGroup {
  /** Null for fixtures that hang on no position. */
  position: Position | null;
  fixtures: Fixture[];
}

/**
 * The plan's fixtures by position, each position's in order along it from the end its units are
 * numbered from. The venue's own fixtures are left out: they aren't the organisation's assets to
 * check. Fixtures on no position come last.
 */
export function rigGroups(plan: PlanDocument): RigGroup[] {
  const ours = plan.fixtures.filter((fixture) => !fixture.venueOwned);
  const groups: RigGroup[] = [];
  for (const position of plan.positions) {
    const along = (fixture: Fixture) =>
      project(position.path, fixture.at).along *
      (position.numberedFrom === "end" ? -1 : 1);
    const fixtures = ours
      .filter((fixture) => fixture.positionId === position.id)
      .sort((a, b) => along(a) - along(b));
    if (fixtures.length) groups.push({ position, fixtures });
  }
  const loose = ours.filter((fixture) => !fixture.positionId);
  if (loose.length) groups.push({ position: null, fixtures: loose });
  return groups;
}

/** What scanning an asset for a fixture comes to. */
export type ScanOutcome =
  /** The asset is this fixture's kind and on no other fixture: link it. */
  | { kind: "link"; asset: ScannedAsset }
  /** It's the asset this fixture already names. */
  | { kind: "confirmed"; asset: ScannedAsset }
  /** It's linked to another fixture on the plan: in the wrong place, or the plan is. */
  | { kind: "elsewhere"; asset: ScannedAsset; fixture: Fixture }
  /** It isn't the asset type this fixture's type is. */
  | { kind: "wrong-type"; asset: ScannedAsset }
  /** The fixture's type has no asset type yet, so nothing can be checked against it. */
  | { kind: "no-asset-type"; asset: ScannedAsset }
  /** No asset has that asset ID. */
  | { kind: "not-found" };

export function scanOutcome(
  plan: PlanDocument,
  fixtureId: string,
  asset: ScannedAsset | null,
): ScanOutcome {
  if (!asset) return { kind: "not-found" };
  const fixture = plan.fixtures.find((f) => f.id === fixtureId);
  if (fixture?.assetUuid === asset.uuid) return { kind: "confirmed", asset };
  const type = plan.fixtureTypes.find((t) => t.id === fixture?.typeId);
  if (!type?.assetTypeUuid) return { kind: "no-asset-type", asset };
  if (type.assetTypeUuid !== asset.assetTypeUUID)
    return { kind: "wrong-type", asset };
  const other = plan.fixtures.find((f) => f.assetUuid === asset.uuid);
  if (other) return { kind: "elsewhere", asset, fixture: other };
  return { kind: "link", asset };
}

/** The plan with a fixture naming an asset, and no other fixture naming it. */
export function linkAsset(
  plan: PlanDocument,
  fixtureId: string,
  assetUuid: string,
): PlanDocument {
  return {
    ...plan,
    fixtures: plan.fixtures.map((fixture) =>
      fixture.id === fixtureId
        ? { ...fixture, assetUuid }
        : fixture.assetUuid === assetUuid
          ? { ...fixture, assetUuid: null }
          : fixture,
    ),
  };
}

/** A few words for a fixture, to tell it from its neighbours: its channel, unit and position. */
export function fixtureName(plan: PlanDocument, fixture: Fixture): string {
  const position = plan.positions.find((p) => p.id === fixture.positionId);
  const parts = [
    fixture.channel && `channel ${fixture.channel}`,
    fixture.unit && `unit ${fixture.unit}`,
    position && `on ${position.name}`,
  ].filter(Boolean);
  const type = plan.fixtureTypes.find((t) => t.id === fixture.typeId);
  return parts.length ? parts.join(", ") : `a ${type?.name ?? "fixture"}`;
}
