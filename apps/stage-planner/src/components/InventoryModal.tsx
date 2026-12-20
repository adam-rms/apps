import { useMemo, useState } from "react";
import {
  Group,
  Modal,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconSearch } from "@tabler/icons-react";
import { CATALOGUE, GROUP_LABELS, ITEMS, type Group as G } from "../catalogue";
import { refreshStock, updatePrefs, useStore } from "../store";
import { saveParts, type PartMap } from "../data";
import { AdamRMSError, errorMessage } from "../bridge";
import { Thumbnail } from "./ItemThumb";
import { Tip } from "./Palette";

export const setAllowOver = (allowOverInventory: boolean) =>
  updatePrefs({ allowOverInventory });

/** Every Tour Stage part, grouped as the catalogue groups them, for the part pickers. */
const PART_OPTIONS = (Object.keys(GROUP_LABELS) as G[]).map((group) => ({
  group: GROUP_LABELS[group],
  items: CATALOGUE.filter((item) => item.group === group).map((item) => ({
    value: item.no,
    label: item.name.replace("Stairville Tour Stage ", ""),
  })),
}));

/**
 * Says which of the organisation's asset types are Tour Stage parts. One asset type per part:
 * choosing a part for a type takes it from any other type that had it.
 */
function withPart(map: PartMap, typeUUID: string, part: string | null) {
  const next: PartMap = {};
  for (const [no, uuid] of Object.entries(map))
    if (uuid !== typeUUID && no !== part) next[no] = uuid;
  if (part) next[part] = typeUUID;
  return next;
}

/** Which of the organisation's asset types are Tour Stage parts, and how many of each are in stock. */
export function InventoryModal({
  opened,
  onClose,
}: {
  opened: boolean;
  onClose: () => void;
}) {
  const project = useStore((s) => s.project);
  const parts = useStore((s) => s.parts);
  const stock = useStore((s) => s.stock);
  const assetTypes = useStore((s) => s.assetTypes);
  const readOnly = useStore((s) => s.readOnly);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [partsOnly, setPartsOnly] = useState(Object.keys(parts.map).length > 0);
  const [saving, setSaving] = useState<string | null>(null);

  const partOf = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(parts.map).map(([no, uuid]) => [uuid, no]),
      ),
    [parts.map],
  );
  const categories = useMemo(
    () =>
      [
        ...new Set(
          assetTypes.flatMap((type) =>
            type.categoryName ? [type.categoryName] : [],
          ),
        ),
      ].sort(),
    [assetTypes],
  );
  const shown = assetTypes.filter(
    (type) =>
      (!partsOnly || partOf[type.uuid]) &&
      (!category || type.categoryName === category) &&
      (!q || type.name.toLowerCase().includes(q.toLowerCase())),
  );

  const choose = async (typeUUID: string, part: string | null) => {
    setSaving(typeUUID);
    try {
      await refreshStock(
        await saveParts({
          map: withPart(parts.map, typeUUID, part),
          version: parts.version,
        }),
      );
    } catch (error) {
      notifications.show({
        color: "red",
        title: "Couldn't save the part",
        message:
          error instanceof AdamRMSError && error.code === "CONFLICT"
            ? "Someone else changed the parts. Reload the page to see their changes."
            : errorMessage(error),
      });
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="xl"
      title={<Title order={4}>Stock</Title>}
    >
      <Stack gap="sm">
        <Tip>
          Choose which of your asset types are Tour Stage parts, such as which
          type is the 2x1 m platform. Plans use what's in stock, counted in
          single pieces, and only what's free during the project. Everyone in
          your organisation shares these choices.
        </Tip>
        <Switch
          checked={project.allowOverInventory}
          onChange={(e) => setAllowOver(e.currentTarget.checked)}
          label="Plan beyond our stock"
          description="Shows every Tour Stage part, and lets your plans use parts you don't have. Only you see this setting."
        />
        <Group gap="xs">
          <TextInput
            size="xs"
            style={{ flex: 1 }}
            placeholder="Search asset types…"
            leftSection={<IconSearch size={14} />}
            value={q}
            onChange={(e) => setQ(e.currentTarget.value)}
          />
          <Select
            size="xs"
            placeholder="All categories"
            clearable
            data={categories}
            value={category}
            onChange={setCategory}
            aria-label="Category"
          />
          <Switch
            size="xs"
            label="Only Tour Stage parts"
            checked={partsOnly}
            onChange={(e) => setPartsOnly(e.currentTarget.checked)}
          />
        </Group>
        {shown.length === 0 ? (
          <Text size="sm">
            {partsOnly
              ? "None of your asset types are Tour Stage parts yet. Turn off “Only Tour Stage parts” to choose some."
              : "No asset types match."}
          </Text>
        ) : (
          <Table verticalSpacing={4} fz="sm" stickyHeader>
            <Table.Thead>
              <Table.Tr>
                <Table.Th />
                <Table.Th>Asset type</Table.Th>
                <Table.Th w={260}>Tour Stage part</Table.Th>
                <Table.Th ta="right" w={80}>
                  In stock
                </Table.Th>
                {stock.free && (
                  <Table.Th ta="right" w={80}>
                    Free
                  </Table.Th>
                )}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {shown.map((type) => {
                const part = partOf[type.uuid] ?? null;
                return (
                  <Table.Tr key={type.uuid}>
                    <Table.Td w={52}>
                      <Thumbnail uuid={type.thumbnailUUID} size={40} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{type.name}</Text>
                      {type.categoryName && (
                        <Text size="xs" c="dimmed">
                          {type.categoryName}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Select
                        size="xs"
                        searchable
                        clearable
                        placeholder="Not a Tour Stage part"
                        data={PART_OPTIONS}
                        value={part}
                        disabled={readOnly || saving !== null}
                        onChange={(v) => void choose(type.uuid, v)}
                        aria-label={`Tour Stage part for ${type.name}`}
                      />
                      {part && ITEMS[part]?.note && (
                        <Text size="xs" c="dimmed" mt={2}>
                          {ITEMS[part].note}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td ta="right">
                      {part ? (stock.owned[part] ?? 0) : "–"}
                    </Table.Td>
                    {stock.free && (
                      <Table.Td ta="right">
                        {part ? (stock.free[part] ?? 0) : "–"}
                      </Table.Td>
                    )}
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
      </Stack>
    </Modal>
  );
}
