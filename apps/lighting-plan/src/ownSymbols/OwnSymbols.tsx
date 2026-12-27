// The organisation's own symbols: the list, importing one from an SVG file, and the form that
// names one and sets its real size, its hanging point and its asset type.
import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  FileButton,
  Group,
  Modal,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Table,
  TagsInput,
  Text,
  TextInput,
} from "@mantine/core";
import { IconFileImport, IconPencil, IconTrash } from "@tabler/icons-react";
import { AssetTypeSelect, can } from "../adamrms";
import { uid } from "../model";
import { SYMBOL_CATEGORIES, type SymbolCategory } from "../symbols/types";
import {
  ownSymbolSchema,
  sizeOf,
  symbolPaths,
  withHangingPoint,
  withWidth,
  type OwnSymbol,
} from "./model";
import { boundsOf } from "./paths";
import {
  deleteOwnSymbol,
  saveOwnSymbol,
  storeErrorMessage,
  type StoredSymbol,
} from "./store";
import { MAX_SVG_CHARACTERS, readSvgShapes } from "./svg";

const KINDS: Record<SymbolCategory, string> = {
  profile: "Profile",
  fresnel: "Fresnel",
  pc: "PC",
  par: "Par",
  flood: "Flood",
  batten: "Batten",
  moving: "Moving light",
  effect: "Effect",
  followspot: "Followspot",
  atmosphere: "Smoke and haze",
  other: "Other light",
  accessory: "Accessory",
  control: "Control",
  staging: "Staging",
  sound: "Sound",
  video: "Video",
  equipment: "Other equipment",
};

const UNNAMED = "Symbol";

/** A symbol being made or changed. `version` is null until it has been saved once. */
export interface SymbolDraft {
  symbol: OwnSymbol;
  version: number | null;
  /** Things in an imported file that weren't shapes, so were left out. */
  skipped?: number;
}

/** A symbol not yet named, from paths drawn on the plan or read from a file. */
export const draftSymbol = (
  paths: { path: string; detailPath: string },
  name = "",
  skipped = 0,
): SymbolDraft => ({
  symbol: ownSymbolSchema.parse({
    id: uid(),
    name: name || "Symbol",
    ...paths,
  }),
  version: null,
  skipped,
});

/** Reads an SVG file into a symbol to name and size. Throws with what to tell the member. */
export async function draftFromSvgFile(file: File): Promise<SymbolDraft> {
  if (file.size > MAX_SVG_CHARACTERS)
    throw new Error("That file is too big. Choose an SVG file under 2 MB.");
  const { subpaths, skipped } = readSvgShapes(await file.text());
  const box = boundsOf(subpaths);
  const drawn = box ? box.maxX - box.minX : 0;
  // A drawing made in millimetres keeps its size. Anything else starts at a typical 300 mm.
  const widthMm = drawn >= 50 && drawn <= 3000 ? drawn : 300;
  return draftSymbol(
    symbolPaths(subpaths, widthMm, true),
    file.name.replace(/\.svg$/i, "").slice(0, 200),
    skipped,
  );
}

/** A symbol's picture, front upwards, with a cross where it hangs. */
export function SymbolPreview({
  symbol,
  size = 120,
  hangingPoint = false,
}: {
  symbol: Pick<OwnSymbol, "path" | "detailPath">;
  size?: number;
  hangingPoint?: boolean;
}) {
  const measured = sizeOf(symbol);
  if (!measured) return <Box w={size} h={size} />;
  const { box } = measured;
  const span = Math.max(box.maxX - box.minX, box.maxY - box.minY, 1);
  const pad = span * 0.08;
  const stroke = span / 80;
  const cross = span / 16;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${(box.minX + box.maxX - span) / 2 - pad} ${
        -(box.minY + box.maxY + span) / 2 - pad
      } ${span + pad * 2} ${span + pad * 2}`}
      role="img"
      aria-label="Symbol"
      style={{ flexShrink: 0, color: "var(--mantine-color-text)" }}
    >
      <g
        transform="scale(1 -1)"
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinejoin="round"
      >
        <path d={symbol.path} fill="var(--mantine-color-body)" />
        <path d={symbol.detailPath} strokeWidth={stroke * 0.6} />
        {hangingPoint && (
          <path
            d={`M${-cross} 0L${cross} 0M0 ${-cross}L0 ${cross}`}
            stroke="var(--mantine-color-red-6)"
            strokeWidth={stroke * 1.5}
          />
        )}
      </g>
    </svg>
  );
}

const round = (n: number) => Math.round(n * 10) / 10;

function SymbolForm({
  draft,
  onSaved,
  onCancel,
}: {
  draft: SymbolDraft;
  onSaved: (saved: StoredSymbol) => void;
  onCancel: () => void;
}) {
  const [symbol, setSymbol] = useState(draft.symbol);
  // One drawn on the plan has no name yet. One from a file starts with the file's name.
  const [name, setName] = useState(
    draft.version === null && symbol.name === UNNAMED ? "" : symbol.name,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const size = sizeOf(symbol);
  const set = (patch: Partial<OwnSymbol>) => setSymbol({ ...symbol, ...patch });
  const number = (value: string | number) =>
    typeof value === "number" && Number.isFinite(value) ? value : null;

  const save = async () => {
    const parsed = ownSymbolSchema.safeParse({ ...symbol, name: name.trim() });
    if (!parsed.success)
      return setError(
        name.trim()
          ? "That drawing has too much detail for a symbol at this size. Make it smaller or simpler."
          : "Give the symbol a name.",
      );
    setSaving(true);
    setError(null);
    try {
      onSaved(await saveOwnSymbol(parsed.data, draft.version));
    } catch (e) {
      setError(storeErrorMessage(e, "save"));
      setSaving(false);
    }
  };

  return (
    <Stack gap="sm">
      {!!draft.skipped && (
        <Alert color="yellow">
          {draft.skipped === 1
            ? "1 thing in the file isn't a shape, so it was left out."
            : `${draft.skipped} things in the file aren't shapes, so they were left out.`}{" "}
          Text, pictures, colours and anything linked from the file never come
          across.
        </Alert>
      )}
      <Group align="flex-start" wrap="nowrap">
        <Stack gap={4} align="center">
          <SymbolPreview symbol={symbol} size={180} hangingPoint />
          <Text size="xs" c="dimmed" ta="center" maw={180}>
            Front at the top. The red cross is where it hangs.
          </Text>
        </Stack>
        <Stack gap="xs" style={{ flex: 1 }}>
          <TextInput
            label="Name"
            description="What it's called in the fixture picker and the paperwork."
            required
            data-autofocus
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
          />
          <SimpleGrid cols={2} spacing="xs">
            <TextInput
              label="Short name"
              maxLength={40}
              value={symbol.shortName}
              onChange={(e) => set({ shortName: e.currentTarget.value })}
            />
            <TextInput
              label="Manufacturer"
              maxLength={200}
              value={symbol.manufacturer}
              onChange={(e) => set({ manufacturer: e.currentTarget.value })}
            />
          </SimpleGrid>
          <TagsInput
            label="Other names"
            description="Anything else people call it, such as a nickname or a model number. Search finds it by these too."
            maxTags={30}
            value={symbol.aliases}
            onChange={(aliases) =>
              set({ aliases: aliases.map((alias) => alias.slice(0, 100)) })
            }
          />
          <Select
            label="Kind"
            description="Lights get a channel number. Staging, sound, video and equipment don't."
            allowDeselect={false}
            data={SYMBOL_CATEGORIES.map((value) => ({
              value,
              label: KINDS[value],
            }))}
            value={symbol.category}
            onChange={(category) =>
              category && set({ category: category as SymbolCategory })
            }
          />
        </Stack>
      </Group>
      {size && (
        <SimpleGrid cols={3} spacing="xs">
          <NumberInput
            label="Real width"
            description={`Its length follows: ${Math.round(size.lengthMm)} mm.`}
            suffix=" mm"
            min={1}
            max={50000}
            value={round(size.widthMm)}
            onChange={(value) => {
              const width = number(value);
              if (width && width > 0) setSymbol(withWidth(symbol, width));
            }}
          />
          <NumberInput
            label="Hangs from the left"
            description="From its left edge to its hanging point."
            suffix=" mm"
            value={round(size.hangFromLeftMm)}
            onChange={(value) => {
              const left = number(value);
              if (left !== null)
                setSymbol(withHangingPoint(symbol, left, size.hangFromBackMm));
            }}
          />
          <NumberInput
            label="Hangs from the back"
            description="From its back edge to its hanging point."
            suffix=" mm"
            value={round(size.hangFromBackMm)}
            onChange={(value) => {
              const back = number(value);
              if (back !== null)
                setSymbol(withHangingPoint(symbol, size.hangFromLeftMm, back));
            }}
          />
        </SimpleGrid>
      )}
      <SimpleGrid cols={3} spacing="xs">
        <NumberInput
          label="Power"
          suffix=" W"
          min={0}
          value={symbol.wattage ?? ""}
          onChange={(value) => set({ wattage: number(value) })}
        />
        <NumberInput
          label="Weight"
          suffix=" kg"
          min={0}
          value={symbol.weightKg ?? ""}
          onChange={(value) => set({ weightKg: number(value) })}
        />
        {can("asset-types.list") && (
          <Box>
            <Text size="sm" fw={500}>
              Asset type
            </Text>
            <AssetTypeSelect
              value={symbol.assetTypeUuid}
              valueName={symbol.assetTypeName}
              onChange={(assetType) =>
                set({
                  assetTypeUuid: assetType?.uuid ?? null,
                  assetTypeName: assetType?.name.slice(0, 300) ?? "",
                })
              }
            />
          </Box>
        )}
      </SimpleGrid>
      {error && <Alert color="red">{error}</Alert>}
      <Group justify="flex-end">
        <Button variant="default" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={save} loading={saving}>
          Save symbol
        </Button>
      </Group>
    </Stack>
  );
}

export function OwnSymbols({
  opened,
  onClose,
  symbols,
  onSymbolsChange,
  canChange,
  starting,
  onUse,
}: {
  opened: boolean;
  onClose: () => void;
  symbols: StoredSymbol[];
  onSymbolsChange: (next: StoredSymbol[]) => void;
  /** Whether this member may add, change and delete the organisation's symbols. */
  canChange: boolean;
  /** A symbol just drawn on the plan, to name and save straight away. */
  starting: SymbolDraft | null;
  /** Makes a symbol the fixture to place. */
  onUse?: (symbol: OwnSymbol) => void;
}) {
  const [draft, setDraft] = useState<SymbolDraft | null>(null);
  const [deleting, setDeleting] = useState<StoredSymbol | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!opened) return;
    setDraft(starting);
    setDeleting(null);
    setError(null);
  }, [opened, starting]);

  const sorted = (next: StoredSymbol[]) =>
    [...next].sort((a, b) => a.symbol.name.localeCompare(b.symbol.name));
  const importFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    try {
      setDraft(await draftFromSvgFile(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that file.");
    }
  };
  const remove = async (stored: StoredSymbol) => {
    setBusy(true);
    try {
      await deleteOwnSymbol(stored);
      onSymbolsChange(symbols.filter((s) => s.symbol.id !== stored.symbol.id));
      setDeleting(null);
    } catch (e) {
      setError(storeErrorMessage(e, "delete"));
    }
    setBusy(false);
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="50rem"
      title={
        draft
          ? draft.version === null
            ? "New symbol"
            : "Edit symbol"
          : deleting
            ? "Delete symbol"
            : "Your symbols"
      }
    >
      {draft ? (
        <SymbolForm
          key={draft.symbol.id}
          draft={draft}
          onCancel={() => (starting ? onClose() : setDraft(null))}
          onSaved={(saved) => {
            onSymbolsChange(
              sorted([
                ...symbols.filter((s) => s.symbol.id !== saved.symbol.id),
                saved,
              ]),
            );
            if (draft.version === null) onUse?.(saved.symbol);
            if (starting) onClose();
            else setDraft(null);
          }}
        />
      ) : deleting ? (
        <Stack gap="sm">
          <Text>
            Delete "{deleting.symbol.name}"? It's removed from the fixture
            picker for everyone in the organisation. Plans that already use it
            keep their own copy of the drawing, so they still open and print.
          </Text>
          {error && <Alert color="red">{error}</Alert>}
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => setDeleting(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button color="red" loading={busy} onClick={() => remove(deleting)}>
              Delete symbol
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            Symbols your organisation has made, shared by all its plans. Import
            one from an SVG file, or draw one on a plan with the line, rectangle
            and ellipse tools, select what you drew and choose Save as symbol.
          </Text>
          {error && <Alert color="red">{error}</Alert>}
          {symbols.length ? (
            <Table verticalSpacing={4}>
              <Table.Tbody>
                {symbols.map((stored) => {
                  const { symbol } = stored;
                  const size = sizeOf(symbol);
                  return (
                    <Table.Tr key={symbol.id}>
                      <Table.Td w={64}>
                        <SymbolPreview symbol={symbol} size={48} />
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" fw={500}>
                          {symbol.manufacturer &&
                          !symbol.name.startsWith(symbol.manufacturer)
                            ? `${symbol.manufacturer} ${symbol.name}`
                            : symbol.name}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {[
                            KINDS[symbol.category],
                            size &&
                              `${Math.round(size.widthMm)} × ${Math.round(size.lengthMm)} mm`,
                            symbol.assetTypeName,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Group gap="xs" justify="flex-end" wrap="nowrap">
                          {onUse && (
                            <Button
                              size="compact-sm"
                              variant="default"
                              onClick={() => {
                                onUse(symbol);
                                onClose();
                              }}
                            >
                              Place on plan
                            </Button>
                          )}
                          {canChange && (
                            <>
                              <Button
                                size="compact-sm"
                                variant="default"
                                leftSection={<IconPencil size={14} />}
                                onClick={() => setDraft(stored)}
                              >
                                Edit
                              </Button>
                              <Button
                                size="compact-sm"
                                variant="default"
                                color="red"
                                leftSection={<IconTrash size={14} />}
                                onClick={() => {
                                  setError(null);
                                  setDeleting(stored);
                                }}
                              >
                                Delete
                              </Button>
                            </>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          ) : (
            <Text size="sm">No symbols yet.</Text>
          )}
          {canChange && (
            <Group>
              <FileButton onChange={importFile} accept=".svg,image/svg+xml">
                {(props) => (
                  <Button
                    variant="default"
                    leftSection={<IconFileImport size={16} />}
                    {...props}
                  >
                    Import SVG
                  </Button>
                )}
              </FileButton>
            </Group>
          )}
        </Stack>
      )}
    </Modal>
  );
}
