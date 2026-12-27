import { Badge, Button, Group, Stack, Text } from "@mantine/core";
import { IconListSearch } from "@tabler/icons-react";
import type { Issue } from "./checks";

/** What the checks found, each with a way to see the fixtures it's about. */
export function Checks({
  issues,
  onShow,
}: {
  issues: Issue[];
  onShow: (fixtureIds: string[]) => void;
}) {
  if (issues.length === 0)
    return (
      <Text c="dimmed">
        No problems found. Channels, addresses, units and loads are checked as
        the plan changes.
      </Text>
    );
  return (
    <Stack gap="xs">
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
            leftSection={<IconListSearch size={16} />}
            style={{ flexShrink: 0 }}
            onClick={() => onShow(issue.fixtureIds)}
          >
            Show {issue.fixtureIds.length === 1 ? "fixture" : "fixtures"}
          </Button>
        </Group>
      ))}
    </Stack>
  );
}
