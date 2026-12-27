import { useEffect, useRef, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconScan, IconUnlink } from "@tabler/icons-react";
import type { PlanDocument } from "../model";
import { can, findAssetById, loadAssetIds, scanLabel } from "./calls";
import {
  fixtureName,
  linkAsset,
  rigGroups,
  scanOutcome,
  type ScannedAsset,
} from "./rigCheck";

const LOOSE = "none";

/** What the last scan or typed asset ID came to, for the member to read. */
type Report =
  | { colour: "green" | "red" | "yellow"; text: string }
  | {
      colour: "yellow";
      text: string;
      /** The asset can be moved to this fixture from the one it's linked to. */
      move: { fixtureId: string; asset: ScannedAsset };
    };

/**
 * The rig check: choose a position, then scan the label of each fixture on it in turn, or type
 * its asset ID. Each scan links the asset to the fixture, or says why it can't: no such asset,
 * the wrong asset type, or an asset the plan has somewhere else.
 */
export function RigCheck({
  plan,
  onChange,
}: {
  plan: PlanDocument;
  /** Leave out for a plan the member can't change. */
  onChange?: (plan: PlanDocument) => void;
}) {
  const groups = rigGroups(plan);
  const [groupId, setGroupId] = useState<string | null>(null);
  const group =
    groups.find((g) => (g.position?.id ?? LOOSE) === groupId) ?? groups[0];
  /** The fixture the next scan is for. */
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [assetIds, setAssetIds] = useState<ReadonlyMap<string, string> | null>(
    null,
  );
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [scanning, setScanning] = useState(true);
  // The plan as this panel last changed it, for a run of scans that outpaces the editor.
  const working = useRef(plan);
  working.current = plan;

  const linked = plan.fixtures
    .map((fixture) => fixture.assetUuid)
    .filter((uuid): uuid is string => !!uuid);
  useEffect(() => {
    if (!can("assets.list") || !linked.length) return;
    let current = true;
    loadAssetIds([...new Set(linked)]).then(
      (ids) => current && setAssetIds(ids),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [linked.join(",")]);

  if (!groups.length)
    return <Text c="dimmed">No fixtures on this plan to check yet.</Text>;
  if (!can("assets.list"))
    return (
      <Text c="dimmed">
        Ask an administrator for access to assets to check the rig.
      </Text>
    );

  const fixtures = group.fixtures;
  const nextUnlinked = (after?: string) => {
    const from = after ? fixtures.findIndex((f) => f.id === after) + 1 : 0;
    const order = [...fixtures.slice(from), ...fixtures.slice(0, from)];
    return (
      order.find(
        (f) => !working.current.fixtures.find((x) => x.id === f.id)?.assetUuid,
      )?.id ?? null
    );
  };
  const current =
    fixtures.find((f) => f.id === currentId)?.id ?? nextUnlinked();
  const done = fixtures.filter((f) => f.assetUuid).length;

  const apply = (next: PlanDocument) => {
    working.current = next;
    onChange?.(next);
  };
  const link = (fixtureId: string, asset: ScannedAsset) => {
    apply(linkAsset(working.current, fixtureId, asset.uuid));
    setChecked((was) => new Set(was).add(fixtureId));
    setAssetIds((was) => new Map(was ?? []).set(asset.uuid, asset.primaryID));
  };

  /** Looks an asset ID up and acts on it for a fixture. True if the fixture is now dealt with. */
  const take = async (fixtureId: string, assetId: string) => {
    let asset: ScannedAsset | null;
    try {
      asset = await findAssetById(assetId);
    } catch {
      setReport({
        colour: "red",
        text: "Couldn't look the asset up. Try again.",
      });
      return false;
    }
    const outcome = scanOutcome(working.current, fixtureId, asset);
    const fixture = working.current.fixtures.find((f) => f.id === fixtureId)!;
    const here = fixtureName(working.current, fixture);
    switch (outcome.kind) {
      case "link":
        link(fixtureId, outcome.asset);
        setReport({
          colour: "green",
          text: `Linked ${outcome.asset.primaryID} to ${here}.`,
        });
        return true;
      case "confirmed":
        setChecked((was) => new Set(was).add(fixtureId));
        setReport({
          colour: "green",
          text: `${outcome.asset.primaryID} is where the plan says, ${here}.`,
        });
        return true;
      case "elsewhere":
        setReport({
          colour: "yellow",
          text: `${outcome.asset.primaryID} is in the wrong place. The plan has it at ${fixtureName(working.current, outcome.fixture)}.`,
          move: { fixtureId, asset: outcome.asset },
        });
        return false;
      case "wrong-type":
        setReport({
          colour: "red",
          text: `${outcome.asset.primaryID} is a ${outcome.asset.assetTypeName}, which isn't the asset type the plan has at ${here}.`,
        });
        return false;
      case "no-asset-type":
        setReport({
          colour: "red",
          text: `The fixture type at ${here} has no asset type. Choose one under Stock first.`,
        });
        return false;
      case "not-found":
        setReport({
          colour: "red",
          text: `No asset has the asset ID "${assetId.trim()}".`,
        });
        return false;
    }
  };

  /** Scans for a fixture, then for each unlinked one after it, until a scan needs the member. */
  const scan = async (fromId: string) => {
    setBusy(true);
    setReport(null);
    let fixtureId: string | null = fromId;
    while (fixtureId) {
      setCurrentId(fixtureId);
      const scanned = await scanLabel();
      if (scanned === "unavailable") {
        setScanning(false);
        setReport({
          colour: "yellow",
          text: "Scanning isn't available here yet. Type each asset ID instead.",
        });
        break;
      }
      if (scanned === null || !(await take(fixtureId, scanned))) break;
      fixtureId = nextUnlinked(fixtureId);
      if (!fixtureId) setCurrentId(null);
    }
    setBusy(false);
  };

  const submitTyped = async () => {
    if (!current || !typed.trim()) return;
    setBusy(true);
    setReport(null);
    if (await take(current, typed)) {
      setTyped("");
      setCurrentId(nextUnlinked(current));
    }
    setBusy(false);
  };

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Select
          label="Position"
          allowDeselect={false}
          data={groups.map((g) => ({
            value: g.position?.id ?? LOOSE,
            label: g.position?.name ?? "Not on a position",
          }))}
          value={group.position?.id ?? LOOSE}
          onChange={(value) => {
            setGroupId(value);
            setCurrentId(null);
            setReport(null);
          }}
        />
        <Text size="sm" c="dimmed">
          {done} of {fixtures.length} linked to an asset.
        </Text>
      </Group>

      {onChange && current && (
        <Group align="flex-end">
          {scanning && (
            <Button
              leftSection={<IconScan size={16} />}
              loading={busy}
              onClick={() => scan(current)}
            >
              Scan
            </Button>
          )}
          <TextInput
            label="Asset ID"
            placeholder="Type an asset ID…"
            value={typed}
            disabled={busy}
            onChange={(e) => setTyped(e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Enter" && void submitTyped()}
          />
          <Button
            variant="default"
            disabled={busy || !typed.trim()}
            onClick={submitTyped}
          >
            Link asset
          </Button>
        </Group>
      )}

      {report && (
        <Alert color={report.colour}>
          <Stack gap="xs" align="flex-start">
            <Text size="sm">{report.text}</Text>
            {"move" in report && onChange && (
              <Button
                size="xs"
                variant="default"
                onClick={() => {
                  const { fixtureId, asset } = report.move;
                  link(fixtureId, asset);
                  setReport({
                    colour: "green",
                    text: `Moved ${asset.primaryID} to ${fixtureName(
                      working.current,
                      working.current.fixtures.find((f) => f.id === fixtureId)!,
                    )}.`,
                  });
                  setCurrentId(nextUnlinked(fixtureId));
                }}
              >
                Move it here
              </Button>
            )}
          </Stack>
        </Alert>
      )}

      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Unit</Table.Th>
            <Table.Th>Channel</Table.Th>
            <Table.Th>Fixture type</Table.Th>
            <Table.Th>Asset</Table.Th>
            <Table.Th />
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {fixtures.map((fixture) => {
            const assetId =
              fixture.assetUuid && assetIds?.get(fixture.assetUuid);
            return (
              <Table.Tr
                key={fixture.id}
                data-fixture={fixture.id}
                bg={
                  onChange && fixture.id === current
                    ? "var(--mantine-primary-color-light)"
                    : undefined
                }
              >
                <Table.Td>{fixture.unit}</Table.Td>
                <Table.Td>{fixture.channel}</Table.Td>
                <Table.Td>
                  {plan.fixtureTypes.find((t) => t.id === fixture.typeId)
                    ?.name ?? "Unknown"}
                </Table.Td>
                <Table.Td>{assetId ?? ""}</Table.Td>
                <Table.Td>
                  {!fixture.assetUuid ? (
                    <Badge variant="light" color="yellow">
                      Not linked
                    </Badge>
                  ) : assetIds && !assetId ? (
                    <Badge variant="light" color="red">
                      Asset not found
                    </Badge>
                  ) : checked.has(fixture.id) ? (
                    <Badge variant="light" color="green">
                      Checked
                    </Badge>
                  ) : (
                    <Badge variant="light" color="gray">
                      Linked
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td>
                  {onChange && (
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      {fixture.id !== current && (
                        <Button
                          size="compact-xs"
                          variant="default"
                          disabled={busy}
                          onClick={() => {
                            setCurrentId(fixture.id);
                            setReport(null);
                          }}
                        >
                          Check this one
                        </Button>
                      )}
                      {fixture.assetUuid && (
                        <Tooltip label="Remove link">
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`Remove link from ${fixtureName(plan, fixture)}`}
                            disabled={busy}
                            onClick={() => {
                              apply({
                                ...plan,
                                fixtures: plan.fixtures.map((f) =>
                                  f.id === fixture.id
                                    ? { ...f, assetUuid: null }
                                    : f,
                                ),
                              });
                              setChecked((was) => {
                                const next = new Set(was);
                                next.delete(fixture.id);
                                return next;
                              });
                            }}
                          >
                            <IconUnlink size={16} />
                          </ActionIcon>
                        </Tooltip>
                      )}
                    </Group>
                  )}
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}
