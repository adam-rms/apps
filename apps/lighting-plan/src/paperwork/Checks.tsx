import { Badge, Button, Group, NumberInput, Stack, Text } from "@mantine/core";
import { IconListSearch, IconMapPin } from "@tabler/icons-react";
import type { Issue } from "./checks";

/**
 * What the checks found, each with a way to see what it's about: in the table for numbering and
 * patch, and on the drawing for how the printed sheet reads.
 */
export function Checks({
  issues,
  onShow,
  minTextPaperMm,
  onMinTextPaperMm,
}: {
  issues: Issue[];
  onShow: (issue: Issue) => void;
  minTextPaperMm: number;
  /** Left out when the plan can't be changed. */
  onMinTextPaperMm?: (minTextPaperMm: number) => void;
}) {
  return (
    <Stack gap="xs">
      <NumberInput
        label="Smallest text (mm on paper)"
        description="Text printed smaller than this is flagged. For example: 1.8 is about 5 point."
        w={320}
        min={0.5}
        max={20}
        step={0.1}
        decimalScale={1}
        disabled={!onMinTextPaperMm}
        value={minTextPaperMm}
        onChange={(value) => {
          const size = Number(value);
          if (size >= 0.5 && size <= 20 && size !== minTextPaperMm)
            onMinTextPaperMm?.(size);
        }}
      />
      {issues.length === 0 && (
        <Text c="dimmed">
          No problems found. Channels, addresses, units, loads and how the
          printed sheet reads are checked as the plan changes.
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
