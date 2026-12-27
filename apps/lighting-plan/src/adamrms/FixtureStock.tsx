import { Badge, Stack, Switch, Text } from "@mantine/core";
import type { Fixture, FixtureType } from "../model";
import { can } from "./calls";
import type { Fault } from "./faults";
import { AssetSelect } from "./AssetSelect";

/**
 * The stock part of a fixture's details: whether it's the venue's own, which one asset it is, and
 * the open maintenance jobs on that asset. It changes nothing itself: `onChange` is handed what
 * to set on the fixtures.
 */
export function FixtureStock({
  fixtures,
  type,
  faults,
  onChange,
  readOnly,
}: {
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
          <AssetSelect
            assetTypeUuid={type.assetTypeUuid}
            value={one.assetUuid}
            disabled={readOnly}
            onChange={(assetUuid) => onChange({ assetUuid }, "Set asset")}
          />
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
