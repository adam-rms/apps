import { Badge, Button, Group, NumberInput, Stack, Text } from "@mantine/core";
import { IconListSearch, IconMapPin } from "@tabler/icons-react";
import type { Page } from "../model";
import type { Issue } from "./checks";

/**
 * What the checks found, each with a way to see what it's about: in the table for numbering and
 * patch, and on the drawing for how the printed sheet reads.
 */
export function Checks({
  issues,
  onShow,
  page,
  onPage,
}: {
  issues: Issue[];
  onShow: (issue: Issue) => void;
  /** The plan's page setup, which holds what the checks measure against. */
  page: Page;
  /** Left out when the plan can't be changed. */
  onPage?: (changes: Partial<Page>, label: string) => void;
}) {
  return (
    <Stack gap="xs">
      <Group align="flex-start">
        <NumberInput
          label="Smallest text (mm on paper)"
          description="Text printed smaller than this is flagged. For example: 1.8 is about 5 point."
          w={320}
          min={0.5}
          max={20}
          step={0.1}
          decimalScale={1}
          disabled={!onPage}
          value={page.minTextPaperMm}
          onChange={(value) => {
            const size = Number(value);
            if (size >= 0.5 && size <= 20 && size !== page.minTextPaperMm)
              onPage?.({ minTextPaperMm: size }, "Set smallest text");
          }}
        />
        <NumberInput
          label="Smallest spacing between fixtures (mm)"
          description="Between hanging points on one position. For example: 450. At 0, only fixtures that overlap are flagged."
          w={320}
          min={0}
          max={5000}
          step={50}
          allowDecimal={false}
          disabled={!onPage}
          value={page.minFixtureSpacingMm}
          onChange={(value) => {
            const spacing = Number(value);
            if (
              value !== "" &&
              spacing >= 0 &&
              spacing <= 5000 &&
              spacing !== page.minFixtureSpacingMm
            )
              onPage?.(
                { minFixtureSpacingMm: spacing },
                "Set smallest spacing",
              );
          }}
        />
      </Group>
      {issues.length === 0 && (
        <Text c="dimmed">
          No problems found. Channels, addresses, units, loads, spacing and how
          the printed sheet reads are checked as the plan changes.
        </Text>
      )}
      {issues.map((issue, index) => (
        <Group key={index} justify="space-between" wrap="nowrap">
          <Group wrap="nowrap" align="flex-start">
            <Badge
              variant="light"
              color={issue.level === "problem" ? "red" : "yellow"}
              w={90}
              tt="none"
              style={{ flexShrink: 0 }}
            >
              {issue.level === "problem" ? "Problem" : "Warning"}
            </Badge>
            <Text size="sm">{issue.message}</Text>
          </Group>
          <Button
            variant="default"
            size="xs"
            leftSection={
              issue.onPlan ? (
                <IconMapPin size={16} />
              ) : (
                <IconListSearch size={16} />
              )
            }
            style={{ flexShrink: 0 }}
            onClick={() => onShow(issue)}
          >
            {issue.onPlan
              ? "Show on plan"
              : `Show ${issue.fixtureIds.length === 1 ? "fixture" : "fixtures"}`}
          </Button>
        </Group>
      ))}
    </Stack>
  );
}
