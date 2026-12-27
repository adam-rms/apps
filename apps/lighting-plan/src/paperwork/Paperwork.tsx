import { useMemo, useState } from "react";
import { Badge, Group, Stack, Tabs } from "@mantine/core";
import type { PlanDocument } from "../model";
import { checkPlan } from "./checks";
import { Checks } from "./Checks";
import { FixtureTable } from "./FixtureTable";
import { checkReadability } from "./readability";
import { Reports } from "./Reports";
import { checkSpacing } from "./spacing";
import type { ReportLayout } from "./reports";

export interface PaperworkProps {
  plan: PlanDocument;
  /**
   * Called with the whole changed plan and a few words on what changed, such as "Set channel",
   * for whoever holds the plan to keep as one undo step. The plan passed in is never altered.
   */
  onChange: (plan: PlanDocument, label: string) => void;
  /** The ids of the fixtures selected, shared with the drawing. */
  selectedIds: string[];
  /**
   * Called with fixture ids from the table. A check on the drawing, such as overlapping text,
   * can also pass the ids of positions and notes, for the drawing to show.
   */
  onSelect: (ids: string[]) => void;
  /** Shows the table and reports without letting anything be changed. */
  readOnly?: boolean;
  /** The organisation's saved custom report layouts. */
  layouts?: ReportLayout[];
  /** Left out, layouts can be tried but not saved. */
  onLayoutsChange?: (layouts: ReportLayout[]) => void;
}

/**
 * A plan's paperwork: every fixture in a table to edit, the reports made from them, and checks
 * on the numbering and patch. It reads and changes the plan document only, so it works with or
 * without the drawing beside it.
 */
export function Paperwork({
  plan,
  onChange,
  selectedIds,
  onSelect,
  readOnly = false,
  layouts = [],
  onLayoutsChange,
}: PaperworkProps) {
  const [tab, setTab] = useState<string | null>("fixtures");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const issues = useMemo(
    () => [
      ...checkPlan(plan),
      ...checkSpacing(plan),
      ...checkReadability(plan),
    ],
    [plan],
  );
  const problems = issues.filter((issue) => issue.level === "problem").length;

  return (
    <Tabs value={tab} onChange={setTab} keepMounted={false}>
      <Tabs.List>
        <Tabs.Tab value="fixtures">Fixtures</Tabs.Tab>
        <Tabs.Tab value="reports">Reports</Tabs.Tab>
        <Tabs.Tab value="checks">
          <Group gap={6}>
            Checks
            {issues.length > 0 && (
              <Badge
                size="sm"
                variant="light"
                color={problems ? "red" : "yellow"}
              >
                {issues.length}
              </Badge>
            )}
          </Group>
        </Tabs.Tab>
      </Tabs.List>
      <Stack pt="md">
        <Tabs.Panel value="fixtures">
          <FixtureTable
            plan={plan}
            onChange={onChange}
            selectedIds={selectedIds}
            onSelect={onSelect}
            readOnly={readOnly}
            selectedOnly={selectedOnly}
            onSelectedOnly={setSelectedOnly}
          />
        </Tabs.Panel>
        <Tabs.Panel value="reports">
          <Reports
            plan={plan}
            layouts={layouts}
            onLayoutsChange={readOnly ? undefined : onLayoutsChange}
          />
        </Tabs.Panel>
        <Tabs.Panel value="checks">
          <Checks
            issues={issues}
            onShow={(issue) => {
              onSelect(issue.fixtureIds);
              if (issue.onPlan) return;
              setSelectedOnly(true);
              setTab("fixtures");
            }}
            page={plan.page}
            onPage={
              readOnly
                ? undefined
                : (changes, label) =>
                    onChange(
                      { ...plan, page: { ...plan.page, ...changes } },
                      label,
                    )
            }
          />
        </Tabs.Panel>
      </Stack>
    </Tabs>
  );
}
