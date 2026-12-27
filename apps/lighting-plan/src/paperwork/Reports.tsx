import { useMemo, useState } from "react";
import {
  Button,
  Checkbox,
  Group,
  MultiSelect,
  NumberInput,
  Paper,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
} from "@mantine/core";
import {
  IconDeviceFloppy,
  IconFileTypeCsv,
  IconFileTypePdf,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { uid, type PlanDocument } from "../model";
import { reportToCsv } from "./csv";
import { download } from "./download";
import { PAPERS, reportToPdf, type PdfOptions } from "./pdf";
import {
  buildCustomReport,
  buildReport,
  DEFAULT_COLOUR_SHEET,
  newLayout,
  REPORTS,
  type Report,
  type ReportKey,
  type ReportLayout,
} from "./reports";
import { planColumns } from "./rows";

interface Props {
  plan: PlanDocument;
  layouts: ReportLayout[];
  onLayoutsChange?: (layouts: ReportLayout[]) => void;
}

/** Each report on screen as it will print, with its PDF and CSV. */
export function Reports({ plan, layouts, onLayoutsChange }: Props) {
  const [chosen, setChosen] = useState<string>("channel-hookup");
  /** A custom layout being changed, before it's saved. */
  const [draft, setDraft] = useState<ReportLayout | null>(null);
  const [paper, setPaper] = useState<PdfOptions["paper"]>("a4");
  const [landscape, setLandscape] = useState(false);
  const [sheet, setSheet] = useState(DEFAULT_COLOUR_SHEET);

  const layout =
    draft?.id === chosen
      ? draft
      : layouts.find((layout) => layout.id === chosen);
  const builtIn = REPORTS.some((report) => report.key === chosen);
  const report = useMemo(
    () =>
      layout
        ? buildCustomReport(plan, layout)
        : buildReport(
            plan,
            builtIn ? (chosen as ReportKey) : "channel-hookup",
            { colourSheet: sheet },
          ),
    [plan, layout, chosen, builtIn, sheet],
  );
  const columns = useMemo(
    () =>
      planColumns(plan).map((column) => ({
        value: column.key,
        label: column.label,
      })),
    [plan],
  );
  const fileName = `${plan.name} - ${report.title}`;
  const change = (changes: Partial<ReportLayout>) =>
    layout && setDraft({ ...layout, ...changes });
  const saved = layouts.some((saved) => saved.id === layout?.id);

  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Group align="flex-end">
          <Select
            label="Report"
            w={280}
            allowDeselect={false}
            data={[
              {
                group: "Reports",
                items: REPORTS.map(({ key, title }) => ({
                  value: key,
                  label: title,
                })),
              },
              {
                group: "Custom reports",
                items: [
                  ...layouts,
                  ...(draft && !layouts.some(({ id }) => id === draft.id)
                    ? [draft]
                    : []),
                ].map(({ id, name }) => ({ value: id, label: name })),
              },
            ]}
            value={chosen}
            onChange={(value) => value && setChosen(value)}
          />
          <Button
            variant="default"
            leftSection={<IconPlus size={16} />}
            onClick={() => {
              const created = newLayout(uid());
              setDraft(created);
              setChosen(created.id);
            }}
          >
            New custom report
          </Button>
        </Group>
        <Group align="flex-end">
          <Select
            label="Paper"
            w={120}
            allowDeselect={false}
            data={Object.entries(PAPERS).map(([value, { label }]) => ({
              value,
              label,
            }))}
            value={paper}
            onChange={(value) => setPaper(value as PdfOptions["paper"])}
          />
          <SegmentedControl
            aria-label="Page orientation"
            data={[
              { value: "portrait", label: "Portrait" },
              { value: "landscape", label: "Landscape" },
            ]}
            value={landscape ? "landscape" : "portrait"}
            onChange={(value) => setLandscape(value === "landscape")}
          />
          <Button
            variant="default"
            leftSection={<IconFileTypePdf size={16} />}
            onClick={() =>
              download(
                `${fileName}.pdf`,
                "application/pdf",
                reportToPdf(report, plan, { paper, landscape }),
              )
            }
          >
            Download PDF
          </Button>
          <Button
            variant="default"
            leftSection={<IconFileTypeCsv size={16} />}
            onClick={() =>
              // The mark at the start tells spreadsheets the file is UTF-8, so "26°" reads right.
              download(
                `${fileName}.csv`,
                "text/csv;charset=utf-8",
                "\uFEFF" + reportToCsv(report),
              )
            }
          >
            Download CSV
          </Button>
        </Group>
      </Group>

      {chosen === "colour-cut-list" && (
        <Group align="flex-end">
          <NumberInput
            label="Sheet width (mm)"
            w={160}
            min={1}
            value={sheet.widthMm}
            onChange={(value) =>
              setSheet({ ...sheet, widthMm: Number(value) || 1 })
            }
          />
          <NumberInput
            label="Sheet height (mm)"
            w={160}
            min={1}
            value={sheet.heightMm}
            onChange={(value) =>
              setSheet({ ...sheet, heightMm: Number(value) || 1 })
            }
          />
          <Text size="sm" c="dimmed" pb={8}>
            Each fixture type's colour frame size sets how many pieces a sheet
            gives.
          </Text>
        </Group>
      )}

      {layout && (
        <Paper withBorder p="md">
          <Stack gap="sm">
            <Group grow align="flex-start">
              <TextInput
                label="Name"
                maxLength={100}
                value={layout.name}
                onChange={(event) =>
                  change({ name: event.currentTarget.value })
                }
              />
              <Select
                label="Group by"
                description="A section for each value, such as each position."
                clearable
                data={columns}
                value={layout.groupBy}
                onChange={(groupBy) => change({ groupBy })}
              />
            </Group>
            <MultiSelect
              label="Columns"
              description="In the order chosen."
              data={columns}
              value={layout.columns}
              onChange={(columns) => change({ columns })}
            />
            <MultiSelect
              label="Sort by"
              description="By the first, then by the next where two rows match."
              data={columns}
              value={layout.sortBy}
              onChange={(sortBy) => change({ sortBy })}
            />
            <Group justify="space-between">
              <Group>
                <Checkbox
                  label="Total fixtures, wattage and weight"
                  checked={layout.totals}
                  onChange={(event) =>
                    change({ totals: event.currentTarget.checked })
                  }
                />
                <Checkbox
                  label="Include spares"
                  checked={layout.includeSpares}
                  onChange={(event) =>
                    change({ includeSpares: event.currentTarget.checked })
                  }
                />
              </Group>
              {onLayoutsChange && (
                <Group>
                  {saved && (
                    <Button
                      variant="default"
                      color="red"
                      leftSection={<IconTrash size={16} />}
                      onClick={() => {
                        onLayoutsChange(
                          layouts.filter(({ id }) => id !== layout.id),
                        );
                        setDraft(null);
                        setChosen("channel-hookup");
                      }}
                    >
                      Delete report
                    </Button>
                  )}
                  <Button
                    leftSection={<IconDeviceFloppy size={16} />}
                    disabled={
                      !layout.name.trim() ||
                      layout.columns.length === 0 ||
                      (saved && draft?.id !== layout.id)
                    }
                    onClick={() => {
                      onLayoutsChange(
                        saved
                          ? layouts.map((old) =>
                              old.id === layout.id ? layout : old,
                            )
                          : [...layouts, layout],
                      );
                      setDraft(null);
                    }}
                  >
                    Save
                  </Button>
                </Group>
              )}
            </Group>
          </Stack>
        </Paper>
      )}

      <ReportTable report={report} />
    </Stack>
  );
}

function ReportTable({ report }: { report: Report }) {
  const align = (index: number) =>
    report.numeric.includes(index) ? "right" : "left";
  const totals = (cells: string[], key: string) => (
    <Table.Tr key={key} fw={700}>
      {cells.map((cell, index) => (
        <Table.Td key={index} ta={align(index)}>
          {cell}
        </Table.Td>
      ))}
    </Table.Tr>
  );
  if (report.sections.every((section) => section.rows.length === 0))
    return <Text c="dimmed">Nothing to list in this report yet.</Text>;
  return (
    <ScrollArea.Autosize mah="65vh" type="auto">
      <Table stickyHeader withTableBorder fz="sm" verticalSpacing={4}>
        <Table.Thead>
          <Table.Tr>
            {report.columns.map((column, index) => (
              <Table.Th key={index} ta={align(index)}>
                {column}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {report.sections.flatMap((section, s) => [
            section.heading !== null && (
              <Table.Tr
                key={`${s}-heading`}
                bg="var(--mantine-color-default-hover)"
              >
                <Table.Td colSpan={report.columns.length} fw={700}>
                  {section.heading}
                </Table.Td>
              </Table.Tr>
            ),
            ...section.rows.map((row, r) => (
              <Table.Tr key={`${s}-${r}`}>
                {row.map((cell, index) => (
                  <Table.Td key={index} ta={align(index)}>
                    {cell}
                  </Table.Td>
                ))}
              </Table.Tr>
            )),
            section.footer && totals(section.footer, `${s}-footer`),
          ])}
          {report.footer && totals(report.footer, "footer")}
        </Table.Tbody>
      </Table>
    </ScrollArea.Autosize>
  );
}
