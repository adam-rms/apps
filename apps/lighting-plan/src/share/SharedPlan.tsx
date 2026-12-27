// What someone sees when they open a plan's public link: the issued copy of the plan to look
// round, its paperwork if that was shared, and a PDF to download. Nothing here can change the
// plan, and the bridge gives a visitor nothing but the copy itself.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Center,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconFileTypePdf,
  IconMaximize,
  IconX,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";
import { adamrms, errorMessage } from "../bridge";
import { Canvas } from "../canvas/Canvas";
import { FIELD_NAMES } from "../canvas/labels";
import { allSheets, download, planPdf } from "../canvas/pdf";
import { FIXTURE_FIELDS } from "../model";
import { Paperwork } from "../paperwork/Paperwork";
import { addressText } from "../paperwork/rows";
import { readIssue, type IssuedPlan } from "./issue";

const nothing = () => undefined;

export function SharedPlan() {
  const [issued, setIssued] = useState<IssuedPlan | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adamrms()
      .publicLinks.read()
      .then(({ data }) => {
        let raw: unknown;
        try {
          raw = JSON.parse(new TextDecoder().decode(data));
        } catch {
          raw = null;
        }
        const read = readIssue(raw);
        if (read.ok) setIssued(read);
        else
          setError(
            read.reason === "NEWER_VERSION"
              ? "This plan was shared from a newer version of the lighting plan App. Reload the page to open it."
              : "This link doesn't show a lighting plan. Ask whoever sent it for a new link.",
          );
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (error)
    return (
      <Alert color="yellow" title="Couldn't open the plan" m="md">
        {error}
      </Alert>
    );
  if (!issued)
    return (
      <Center h={200}>
        <Loader />
      </Center>
    );
  return <Viewer issued={issued} />;
}

function Viewer({ issued }: { issued: IssuedPlan }) {
  const { plan: stored, pictures } = issued;
  const sheets = useMemo(() => allSheets(stored), [stored]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [view, setView] = useState<"plan" | "paperwork">("plan");
  const [selection, setSelection] = useState<string[]>([]);
  const [fitKey, setFitKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const zoom = useRef<((factor: number) => void) | null>(null);
  const shown = sheets[sheetIndex];

  const issuedOn = issued.issuedAt
    ? new Date(issued.issuedAt).toLocaleString(adamrms().context.locale, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  const fixture =
    selection.length === 1
      ? stored.fixtures.find((f) => f.id === selection[0])
      : undefined;
  const type = fixture
    ? stored.fixtureTypes.find((t) => t.id === fixture.typeId)
    : undefined;
  const position = fixture?.positionId
    ? stored.positions.find((p) => p.id === fixture.positionId)
    : undefined;
  const facts = fixture
    ? FIXTURE_FIELDS.map((field) => ({
        name: FIELD_NAMES[field],
        value: field === "address" ? addressText(fixture) : fixture[field],
      })).filter((fact) => fact.value)
    : [];

  const exportPdf = async () => {
    setExporting(true);
    try {
      download(
        await planPdf(sheets, pictures),
        `${stored.name}.pdf`,
        "application/pdf",
      );
    } catch (e) {
      notifications.show({
        color: "red",
        message: `Couldn't make the PDF. ${errorMessage(e)}`,
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Box
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Group
        gap="xs"
        p="xs"
        justify="space-between"
        style={{ flexShrink: 0, rowGap: 6 }}
      >
        <Box miw={0} style={{ flex: "1 1 160px" }}>
          <Text fw={600} truncate>
            {stored.name}
          </Text>
          {issuedOn && (
            <Text size="xs" truncate>
              As it was on {issuedOn}
            </Text>
          )}
        </Box>
        <Group gap="xs" wrap="nowrap">
          {issued.paperwork && (
            <SegmentedControl
              size="xs"
              aria-label="What to show"
              value={view}
              onChange={(value) => setView(value as "plan" | "paperwork")}
              data={[
                { value: "plan", label: "Plan" },
                { value: "paperwork", label: "Paperwork" },
              ]}
            />
          )}
          <Button
            size="xs"
            variant="default"
            leftSection={<IconFileTypePdf size={16} />}
            loading={exporting}
            onClick={exportPdf}
          >
            Download PDF
          </Button>
        </Group>
      </Group>
      {view === "paperwork" ? (
        <Box p="sm" style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <Paperwork
            plan={stored}
            onChange={nothing}
            selectedIds={selection}
            onSelect={setSelection}
            readOnly
          />
        </Box>
      ) : (
        <Box style={{ position: "relative", flex: 1, minHeight: 0 }}>
          <Canvas
            plan={shown.plan}
            layout={shown.layout}
            tool="select"
            typeId={null}
            layerId={stored.layers[0].id}
            gridMm={0}
            selection={selection}
            onSelect={setSelection}
            onChange={nothing}
            onNote={nothing}
            onEditNote={nothing}
            images={pictures}
            readOnly
            fitKey={`${sheetIndex}:${fitKey}`}
            sheetNumber={shown.number}
            zoomRef={zoom}
          />
          {sheets.length > 1 && (
            <Group
              gap={4}
              style={{ position: "absolute", left: 8, bottom: 8, zIndex: 2 }}
            >
              {sheets.map((_, index) => (
                <Button
                  key={index}
                  size="compact-xs"
                  variant={index === sheetIndex ? "filled" : "default"}
                  onClick={() => setSheetIndex(index)}
                >
                  {(index > 0 && stored.sheets[index - 1].name) ||
                    `Sheet ${index + 1}`}
                </Button>
              ))}
            </Group>
          )}
          <ActionIcon.Group
            style={{ position: "absolute", right: 8, bottom: 8, zIndex: 2 }}
          >
            <ActionIcon
              size="lg"
              variant="default"
              aria-label="Zoom out"
              onClick={() => zoom.current?.(1 / 1.3)}
            >
              <IconZoomOut size={18} />
            </ActionIcon>
            <ActionIcon
              size="lg"
              variant="default"
              aria-label="Zoom in"
              onClick={() => zoom.current?.(1.3)}
            >
              <IconZoomIn size={18} />
            </ActionIcon>
            <ActionIcon
              size="lg"
              variant="default"
              aria-label="Fit the sheet"
              onClick={() => setFitKey((n) => n + 1)}
            >
              <IconMaximize size={18} />
            </ActionIcon>
          </ActionIcon.Group>
          {fixture && (
            <Paper
              withBorder
              shadow="sm"
              p="xs"
              style={{
                position: "absolute",
                left: 8,
                top: 8,
                zIndex: 2,
                maxWidth: "min(280px, calc(100% - 16px))",
              }}
            >
              <Stack gap={2}>
                <Group justify="space-between" wrap="nowrap" gap="xs">
                  <Text fw={600} size="sm">
                    {type?.name ?? "Fixture"}
                  </Text>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    color="gray"
                    aria-label="Close"
                    onClick={() => setSelection([])}
                  >
                    <IconX size={14} />
                  </ActionIcon>
                </Group>
                {position && <Text size="xs">On {position.name}</Text>}
                {facts.map((fact) => (
                  <Text key={fact.name} size="xs">
                    {fact.name}: {fact.value}
                  </Text>
                ))}
              </Stack>
            </Paper>
          )}
        </Box>
      )}
    </Box>
  );
}
