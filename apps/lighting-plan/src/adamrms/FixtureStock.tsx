import { useState } from "react";
import {
  ActionIcon,
  Badge,
  Group,
  Stack,
  Switch,
  Text,
  Tooltip,
} from "@mantine/core";
import { IconScan } from "@tabler/icons-react";
import type { Fixture, FixtureType, PlanDocument } from "../model";
import { can, findAssetById, scanLabel } from "./calls";
import { fixtureName, scanOutcome } from "./rigCheck";
import type { Fault } from "./faults";
import { AssetSelect } from "./AssetSelect";

/**
 * The stock part of a fixture's details: whether it's the venue's own, which one asset it is, and
 * the open maintenance jobs on that asset. It changes nothing itself: `onChange` is handed what
 * to set on the fixtures.
 */
export function FixtureStock({
  plan,
  fixtures,
  type,
  faults,
  onChange,
  readOnly,
}: {
  plan: PlanDocument;
  /** The fixtures selected. An asset can be chosen when there's one. */
  fixtures: Fixture[];
  /** Their fixture type, if they share one. */
  type: FixtureType | undefined;
  faults: ReadonlyMap<string, Fault[]>;
  onChange: (
    patch: Pick<Fixture, "assetUuid"> | Pick<Fixture, "venueOwned">,
    label: string,
  ) => void;
  readOnly: boolean;
}) {
  const one = fixtures.length === 1 ? fixtures[0] : null;
  const jobs = one ? (faults.get(one.id) ?? []) : [];
  const [scanning, setScanning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  /** Scans an asset's label and links that asset to the fixture, or says why it can't. */
  const scan = async (fixture: Fixture) => {
    setProblem(null);
    setScanning(true);
    try {
      const scanned = await scanLabel();
      if (scanned === null) return;
      if (scanned === "unavailable")
        return setProblem(
          "Scanning isn't available here yet. Choose the asset instead.",
        );
      const outcome = scanOutcome(
        plan,
        fixture.id,
        await findAssetById(scanned),
      );
      if (outcome.kind === "link")
        onChange({ assetUuid: outcome.asset.uuid }, "Set asset");
      else if (outcome.kind === "not-found")
        setProblem(`No asset has the asset ID "${scanned}".`);
      else if (outcome.kind === "elsewhere")
        setProblem(
          `${outcome.asset.primaryID} is already linked to ${fixtureName(plan, outcome.fixture)}. Move it with Rig check, in Equipment.`,
        );
      else if (outcome.kind !== "confirmed")
        setProblem(
          `${outcome.asset.primaryID} is a ${outcome.asset.assetTypeName}, which isn't this fixture type's asset type.`,
        );
    } catch {
      setProblem("Couldn't look the asset up. Try again.");
    } finally {
      setScanning(false);
    }
  };
  return (
    <>
      <Switch
        size="xs"
        label="Venue's own"
        description="On leaves it out of the equipment the project needs."
        checked={fixtures.every((fixture) => fixture.venueOwned)}
        disabled={readOnly}
        onChange={(e) =>
          onChange({ venueOwned: e.currentTarget.checked }, "Set venue's own")
        }
      />
      {one &&
        can("assets.list") &&
        (type?.assetTypeUuid ? (
          <>
            <Group gap="xs" align="flex-end" wrap="nowrap">
              <div style={{ flex: 1, minWidth: 0 }}>
                <AssetSelect
                  assetTypeUuid={type.assetTypeUuid}
                  value={one.assetUuid}
                  disabled={readOnly}
                  onChange={(assetUuid) => {
                    setProblem(null);
                    onChange({ assetUuid }, "Set asset");
                  }}
                />
              </div>
              {!readOnly && (
                <Tooltip label="Scan the asset's label">
                  <ActionIcon
                    variant="default"
                    size={30}
                    aria-label="Scan the asset's label"
                    loading={scanning}
                    onClick={() => scan(one)}
                  >
                    <IconScan size={16} />
                  </ActionIcon>
                </Tooltip>
              )}
            </Group>
            {problem && (
              <Text size="xs" c="red">
                {problem}
              </Text>
            )}
          </>
        ) : (
          <Text size="xs" c="dimmed">
            To say which asset this is, first choose its fixture type's asset
            type in Equipment.
          </Text>
        ))}
      {jobs.length > 0 && (
        <Stack gap={4}>
          <Text size="xs" fw={600}>
            Open maintenance jobs
          </Text>
          {jobs.map((job) => (
            <Stack key={job.jobUuid} gap={2} align="flex-start">
              <Text size="xs">
                #{job.number} {job.title}. Priority: {job.priority}.
              </Text>
              {job.blocks && (
                <Badge size="xs" variant="light" color="red">
                  Can't go out
                </Badge>
              )}
            </Stack>
          ))}
        </Stack>
      )}
    </>
  );
}
