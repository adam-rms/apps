import { useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Group,
  Paper,
  Stack,
  Switch,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconPlaylistAdd, IconPrinter } from "@tabler/icons-react";
import { useStore } from "../store";
import { adamrms, errorMessage } from "../bridge";
import { CATALOGUE, ITEMS } from "../catalogue";
import type { Plan, Project } from "../types";
import type { Analysis } from "../lib/analysis";
import { bom, type BomLine } from "../lib/bom";
import { ItemThumb } from "./ItemThumb";
import { setAllowOver } from "./InventoryModal";

/** Adds each part with an asset type to the project, as many as the plan needs. */
function AddToProject({ plan, lines }: { plan: Plan; lines: BomLine[] }) {
  const map = useStore((s) => s.parts.map);
  const canAdd =
    useStore((s) => s.status === "ready") &&
    adamrms().context.canCall["project-lines.add"];
  const [adding, setAdding] = useState(false);
  const adds = lines.filter((l) => map[l.no] && l.pieces > 0);
  const missing = lines.filter((l) => !map[l.no] && l.pieces > 0);
  if (!canAdd) return null;
  const add = async () => {
    setAdding(true);
    const projectUUID = adamrms().context.record.uuid;
    let added = 0;
    try {
      for (const l of adds) {
        await adamrms().functions.call("project-lines.add", {
          projectUUID,
          kind: "ASSET_TYPE",
          assetTypeUUID: map[l.no],
          quantity: l.pieces,
        });
        added++;
      }
      notifications.show({
        color: "teal",
        message: `Added ${added} asset ${added === 1 ? "type" : "types"} to the project.`,
      });
    } catch (error) {
      notifications.show({
        color: "red",
        title: `Added ${added} of ${adds.length}`,
        message: errorMessage(error),
      });
    } finally {
      setAdding(false);
    }
  };
  const confirm = () =>
    modals.openConfirmModal({
      title: `Add “${plan.name}” to the project?`,
      children: (
        <Stack gap="xs">
          <Text size="sm">
            Adds {adds.length} asset {adds.length === 1 ? "type" : "types"} to
            the project's assets, as many as this plan needs. Anything already
            on the project stays, so this can add the same parts twice.
          </Text>
          {missing.length > 0 && (
            <Text size="sm">
              {missing.length}{" "}
              {missing.length === 1 ? "part has" : "parts have"} no asset type,
              so {missing.length === 1 ? "it isn't" : "they aren't"} added:{" "}
              {missing.map((l) => ITEMS[l.no]?.short ?? l.label).join(", ")}.
              Choose them in Stock.
            </Text>
          )}
        </Stack>
      ),
      labels: { confirm: "Add to project", cancel: "Cancel" },
      onConfirm: () => void add(),
    });
  return (
    <Button
      variant="default"
      leftSection={<IconPlaylistAdd size={16} />}
      loading={adding}
      disabled={!adds.length}
      onClick={confirm}
    >
      Add to project
    </Button>
  );
}

export function PartsView({
  project,
  plan,
  a,
}: {
  project: Project;
  plan: Plan;
  a: Analysis;
}) {
  const lines = bom(project, plan, a);
  const short = lines.filter((l) => l.shortPieces > 0);
  const used = new Set(lines.map((l) => l.no));
  const spare = CATALOGUE.filter(
    (i) => (project.inventory[i.no] ?? 0) > 0 && !used.has(i.no),
  );

  return (
    <Stack gap="md" p="md" maw={1100} mx="auto" className="print-root">
      <Group justify="space-between" className="no-print">
        <Switch
          checked={project.allowOverInventory}
          onChange={(e) => setAllowOver(e.currentTarget.checked)}
          label="Plan beyond our stock"
        />
        <Group gap="xs">
          <AddToProject plan={plan} lines={lines} />
          <Button
            variant="default"
            leftSection={<IconPrinter size={16} />}
            onClick={() => window.print()}
          >
            Print
          </Button>
        </Group>
      </Group>
      <Paper withBorder p="md">
        <Title order={3} mb="xs">
          Parts for “{plan.name}”
        </Title>
        <Table fz="sm" verticalSpacing={4}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th />
              <Table.Th>Part</Table.Th>
              <Table.Th ta="right">Needed</Table.Th>
              <Table.Th ta="right">In stock</Table.Th>
              <Table.Th ta="right">Weight</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {lines.map((l) => (
              <Table.Tr key={l.no}>
                <Table.Td w={52}>
                  <ItemThumb no={l.no} size={40} />
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{l.label}</Text>
                  {l.why && (
                    <Text size="xs" c="dimmed">
                      Estimate: {l.why.toLowerCase()}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td ta="right">{l.pieces}</Table.Td>
                <Table.Td ta="right">
                  {l.shortPieces > 0 ? (
                    <Badge color={l.hard ? "red" : "orange"} variant="light">
                      {l.ownedPieces} · short {l.shortPieces}
                    </Badge>
                  ) : (
                    l.ownedPieces
                  )}
                </Table.Td>
                <Table.Td ta="right">
                  <Text size="xs" c="dimmed">
                    {l.weight != null ? `${l.weight.toFixed(1)} kg` : "–"}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Text size="xs" c="dimmed" mt={4}>
          All counts are single pieces. Platforms, legs, handrails and stairs
          come from the plan; connectors are estimated from the layout.
        </Text>
      </Paper>

      <Paper withBorder p="md">
        <Group gap="xs" mb="xs">
          <Title order={3}>Not in stock</Title>
        </Group>
        {short.length === 0 ? (
          <Text size="sm">Your stock has everything this plan needs.</Text>
        ) : (
          <>
            {!project.allowOverInventory && (
              <Alert color="orange" mb="xs" p="xs">
                <Text size="xs">
                  Only estimated connectors are short. Turn on “Plan beyond our
                  stock” to plan with platforms, legs or handrails you don't
                  have.
                </Text>
              </Alert>
            )}
            <Table fz="sm" verticalSpacing={4}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th />
                  <Table.Th>Part</Table.Th>
                  <Table.Th ta="right">Pieces short</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {short.map((l) => (
                  <Table.Tr key={l.no}>
                    <Table.Td w={52}>
                      <ItemThumb no={l.no} size={40} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{ITEMS[l.no]?.name}</Text>
                      {ITEMS[l.no]?.note && (
                        <Text size="xs" c="dimmed">
                          {ITEMS[l.no].note}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td ta="right">
                      <b>{l.shortPieces}</b>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
            <Text size="xs" c="dimmed" mt={4}>
              Hire them in for the project, or change the plan to use what's in
              stock.
            </Text>
          </>
        )}
      </Paper>

      {spare.length > 0 && (
        <Paper withBorder p="md">
          <Title order={4} mb="xs">
            In stock but not used in this plan
          </Title>
          <Group gap="xs">
            {spare.map((i) => (
              <Badge
                key={i.no}
                variant="default"
                size="lg"
                leftSection={<ItemThumb no={i.no} size={18} />}
              >
                {project.inventory[i.no] ?? 0} × {i.short}
              </Badge>
            ))}
          </Group>
        </Paper>
      )}
    </Stack>
  );
}
