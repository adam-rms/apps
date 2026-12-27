import { useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Tabs,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconPlaylistAdd } from "@tabler/icons-react";
import type { PlanDocument } from "../model";
import { adamrms, errorMessage } from "../bridge";
import {
  addEquipmentToProject,
  can,
  loadFaults,
  loadPlanStock,
  type PlanStock,
} from "./calls";
import { equipmentNeeded, linkAssetType, type StockRow } from "./equipment";
import type { Fault } from "./faults";
import { AssetTypeSelect } from "./AssetTypeSelect";
import { RigCheck } from "./RigCheck";

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

const date = (iso: string) =>
  new Date(iso).toLocaleDateString(adamrms().context.locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

function StockBadge({ row }: { row: StockRow }) {
  if (!row.found)
    return (
      <Badge variant="light" color="gray" style={{ flexShrink: 0 }}>
        Asset type not found
      </Badge>
    );
  if (row.short > 0)
    return (
      <Badge variant="light" color="red">
        Short {row.short}
      </Badge>
    );
  return (
    <Badge variant="light" color="green">
      Available
    </Badge>
  );
}

/**
 * Asks before anything goes on the project. It lists each asset type and how many will be added,
 * and the member can leave any out.
 */
function AddToProjectModal({
  rows,
  onClose,
  onAdded,
}: {
  rows: StockRow[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const chosen = rows.filter((row) => !left.has(row.assetTypeUuid));
  const total = chosen.reduce((sum, row) => sum + row.toAdd, 0);

  const add = async () => {
    setAdding(true);
    const result = await addEquipmentToProject(
      chosen.map((row) => ({
        assetTypeUuid: row.assetTypeUuid,
        quantity: row.toAdd,
      })),
    );
    setAdding(false);
    if (result.error)
      notifications.show({
        color: "red",
        title: `Added ${result.added} of ${count(chosen.length, "asset type", "asset types")}`,
        message: errorMessage(result.error),
      });
    else
      notifications.show({
        color: "green",
        message: `Added ${count(total, "asset", "assets")} to the project.`,
      });
    onAdded();
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title="Add the plan's equipment to the project?"
      size="lg"
      closeOnClickOutside={!adding}
    >
      <Stack>
        <Text size="sm">
          This adds a line to the project for each asset type below, for as many
          as the plan needs beyond what the project already has. Each brings its
          accessories, such as a clamp, and is priced as if it was added on the
          project. Nothing already on the project changes.
        </Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th />
              <Table.Th>Asset type</Table.Th>
              <Table.Th ta="right" style={{ whiteSpace: "nowrap" }}>
                On the plan
              </Table.Th>
              <Table.Th ta="right" style={{ whiteSpace: "nowrap" }}>
                On the project
              </Table.Th>
              <Table.Th ta="right" style={{ whiteSpace: "nowrap" }}>
                To add
              </Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((row) => (
              <Table.Tr key={row.assetTypeUuid}>
                <Table.Td w={32}>
                  <Checkbox
                    aria-label={`Add ${row.name}`}
                    checked={!left.has(row.assetTypeUuid)}
                    disabled={adding}
                    onChange={(event) => {
                      const next = new Set(left);
                      if (event.currentTarget.checked)
                        next.delete(row.assetTypeUuid);
                      else next.add(row.assetTypeUuid);
                      setLeft(next);
                    }}
                  />
                </Table.Td>
                <Table.Td>
                  {row.name}
                  {row.short > 0 && (
                    <Text size="xs" c="red">
                      The plan needs {row.short} more than{" "}
                      {row.short === 1 ? "is" : "are"} free. The line will show
                      a shortage.
                    </Text>
                  )}
                </Table.Td>
                <Table.Td ta="right">{row.needed}</Table.Td>
                <Table.Td ta="right">{row.onProject}</Table.Td>
                <Table.Td ta="right" fw={600}>
                  {row.toAdd}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={adding}>
            Cancel
          </Button>
          <Button onClick={add} loading={adding} disabled={!chosen.length}>
            Add {count(total, "asset", "assets")} to the project
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * A plan's equipment beside the organisation's stock: which asset type each fixture type is, how
 * many are free for the project's dates, what the project already has, and open maintenance jobs
 * on fixtures that name their asset. From a project, it adds what's missing to the project, after
 * the member confirms it.
 *
 * It only reads the plan. Choosing an asset type hands back a changed plan through `onChange`,
 * for whoever holds the open plan to keep and save.
 */
function StockPanel({
  plan,
  onChange,
}: {
  plan: PlanDocument;
  /** Leave out for a plan the member can't change. */
  onChange?: (plan: PlanDocument) => void;
}) {
  const [stock, setStock] = useState<PlanStock | null>(null);
  const [faults, setFaults] = useState<Map<string, Fault[]>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [checking, setChecking] = useState(false);
  const [reloads, setReloads] = useState(0);
  const onProject = adamrms().context.record.type === "project";
  const equipment = equipmentNeeded(plan);
  // What the stock depends on: which asset types, and how many of each.
  const needs = equipment.rows
    .map((row) => `${row.assetTypeUuid}:${row.needed}`)
    .join(",");
  const assets = plan.fixtures.map((fixture) => fixture.assetUuid).join(",");

  useEffect(() => {
    if (!can("availability.check")) return;
    let current = true;
    loadPlanStock(plan).then(
      (loaded) => {
        if (!current) return;
        setStock(loaded);
        setError(null);
      },
      (e) => current && setError(errorMessage(e)),
    );
    return () => {
      current = false;
    };
  }, [needs, reloads]);

  useEffect(() => {
    if (!can("maintenance-jobs.list")) return;
    let current = true;
    // Faults are extra: the rest of the panel works without them.
    loadFaults(plan).then(
      (loaded) => current && setFaults(loaded),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [assets]);

  const rows = new Map(stock?.rows.map((row) => [row.assetTypeUuid, row]));
  const toAdd = (stock?.rows ?? []).filter((row) => row.toAdd > 0);
  const canAdd = onProject && can("project-lines.add") && !!stock?.linesRead;
  // The venue's own fixtures aren't equipment the project needs.
  const ours = plan.fixtures.filter((fixture) => !fixture.venueOwned);
  const venueOwned = plan.fixtures.length - ours.length;
  const used = plan.fixtureTypes.filter((type) =>
    ours.some((fixture) => fixture.typeId === type.id),
  );
  const faulty = plan.fixtures.filter((fixture) => faults.has(fixture.id));

  // Reads the stock and the project again first, so what the member confirms is what's added.
  const confirm = async () => {
    setChecking(true);
    try {
      setStock(await loadPlanStock(plan));
      setError(null);
      setConfirming(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setChecking(false);
    }
  };

  const link = (
    typeId: string,
    assetType: Parameters<typeof linkAssetType>[1],
  ) =>
    onChange?.({
      ...plan,
      fixtureTypes: plan.fixtureTypes.map((type) =>
        type.id === typeId ? linkAssetType(type, assetType) : type,
      ),
    });

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={4}>Equipment</Title>
          <Text size="sm" c="dimmed">
            {!can("availability.check")
              ? "Ask an administrator for access to assets to see what's in stock."
              : !onProject
                ? "What this plan uses, beside everything in stock."
                : stock?.period
                  ? `Free from ${date(stock.period.start)}${
                      stock.period.end ? ` to ${date(stock.period.end)}` : ""
                    }, the project's dates.`
                  : "The project has no dates yet, so nothing counts as booked elsewhere."}
          </Text>
        </div>
        {canAdd && (
          <Button
            variant="default"
            leftSection={<IconPlaylistAdd size={16} />}
            disabled={!toAdd.length}
            loading={checking}
            onClick={confirm}
          >
            Add to project
          </Button>
        )}
      </Group>

      {error && (
        <Alert color="red" title="Couldn't check the stock">
          {error}
        </Alert>
      )}

      {used.length === 0 ? (
        <Text c="dimmed">
          {venueOwned
            ? "Every fixture on this plan is the venue's own."
            : "No fixtures on this plan yet."}
        </Text>
      ) : (
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Fixture type</Table.Th>
              <Table.Th>Asset type</Table.Th>
              <Table.Th ta="right" style={{ whiteSpace: "nowrap" }}>
                On the plan
              </Table.Th>
              {onProject && (
                <Table.Th ta="right" style={{ whiteSpace: "nowrap" }}>
                  On the project
                </Table.Th>
              )}
              <Table.Th ta="right" style={{ whiteSpace: "nowrap" }}>
                {onProject ? "Free" : "In stock"}
              </Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {used.map((type) => {
              const row = type.assetTypeUuid
                ? rows.get(type.assetTypeUuid)
                : undefined;
              const loading =
                !!type.assetTypeUuid &&
                !row &&
                !error &&
                can("availability.check");
              return (
                <Table.Tr key={type.id}>
                  <Table.Td>{type.name}</Table.Td>
                  <Table.Td miw={220}>
                    {can("asset-types.list") ? (
                      <AssetTypeSelect
                        value={type.assetTypeUuid}
                        valueName={row?.name ?? type.name}
                        disabled={!onChange}
                        onChange={(assetType) => link(type.id, assetType)}
                      />
                    ) : (
                      (row?.name ?? (type.assetTypeUuid ? type.name : "None"))
                    )}
                  </Table.Td>
                  <Table.Td ta="right">
                    {ours.filter((f) => f.typeId === type.id).length}
                  </Table.Td>
                  {onProject && (
                    <Table.Td ta="right">
                      {row && stock?.linesRead ? row.onProject : ""}
                    </Table.Td>
                  )}
                  <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}>
                    {loading && <Loader size="xs" />}
                    {row?.found &&
                      `${onProject ? row.available : row.total}${
                        onProject ? ` of ${row.total}` : ""
                      }`}
                  </Table.Td>
                  <Table.Td>
                    {row && (
                      <Stack gap={4} align="flex-start">
                        <StockBadge row={row} />
                        {row.blocked > 0 && (
                          <Badge variant="light" color="yellow">
                            {row.blocked} in maintenance
                          </Badge>
                        )}
                        {row.fixtureTypeIds.length > 1 && (
                          <Text size="xs" c="dimmed">
                            {row.needed} needed across{" "}
                            {row.fixtureTypeIds.length} fixture types
                          </Text>
                        )}
                      </Stack>
                    )}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      )}

      {venueOwned > 0 && used.length > 0 && (
        <Text size="sm" c="dimmed">
          {count(venueOwned, "fixture is", "fixtures are")} the venue's own, so{" "}
          {venueOwned === 1 ? "it isn't" : "they aren't"} counted here.
        </Text>
      )}

      {equipment.unlinked.length > 0 && can("asset-types.list") && (
        <Text size="sm" c="dimmed">
          {count(
            equipment.unlinked.length,
            "fixture type has",
            "fixture types have",
          )}{" "}
          no asset type, so {equipment.unlinked.length === 1 ? "it" : "they"}{" "}
          can't be checked against stock or added to the project.
        </Text>
      )}

      {faulty.length > 0 && (
        <Stack gap="xs">
          <Title order={5}>Open maintenance jobs</Title>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Fixture</Table.Th>
                <Table.Th>Job</Table.Th>
                <Table.Th>Priority</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {faulty.flatMap((fixture) =>
                (faults.get(fixture.id) ?? []).map((fault) => (
                  <Table.Tr key={`${fixture.id} ${fault.jobUuid}`}>
                    <Table.Td>
                      {plan.fixtureTypes.find((t) => t.id === fixture.typeId)
                        ?.name ?? "Fixture"}
                      {fixture.channel && `, channel ${fixture.channel}`}
                      {fixture.unit && `, unit ${fixture.unit}`}
                    </Table.Td>
                    <Table.Td>
                      #{fault.number} {fault.title}
                    </Table.Td>
                    <Table.Td>{fault.priority}</Table.Td>
                    <Table.Td>
                      {fault.blocks && (
                        <Badge variant="light" color="red">
                          Can't go out
                        </Badge>
                      )}
                    </Table.Td>
                  </Table.Tr>
                )),
              )}
            </Table.Tbody>
          </Table>
        </Stack>
      )}

      {confirming && toAdd.length > 0 && (
        <AddToProjectModal
          rows={toAdd}
          onClose={() => setConfirming(false)}
          onAdded={() => {
            setConfirming(false);
            setReloads((n) => n + 1);
          }}
        />
      )}
    </Stack>
  );
}

/**
 * A plan's equipment, in two parts. Stock sets what the plan uses beside what the organisation
 * has. Rig check says which asset each fixture is, by scanning along each position.
 *
 * It only reads the plan. A change hands back a changed plan through `onChange`, for whoever
 * holds the open plan to keep and save.
 */
export function EquipmentPanel(props: {
  plan: PlanDocument;
  /** Leave out for a plan the member can't change. */
  onChange?: (plan: PlanDocument) => void;
}) {
  return (
    <Tabs defaultValue="stock" keepMounted={false}>
      <Tabs.List mb="md">
        <Tabs.Tab value="stock">Stock</Tabs.Tab>
        <Tabs.Tab value="rig-check">Rig check</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="stock">
        <StockPanel {...props} />
      </Tabs.Panel>
      <Tabs.Panel value="rig-check">
        <RigCheck {...props} />
      </Tabs.Panel>
    </Tabs>
  );
}
