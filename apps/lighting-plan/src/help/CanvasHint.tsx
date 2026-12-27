// What's shown over the drawing to explain it: a hint for the tool in hand, and a few first
// steps on a plan with nothing on it. Neither gets in the way of the pointer.
import { ActionIcon, List, Paper, Stack, Text } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
import type { PlanDocument } from "../model";
import { hintFor, isEmpty } from "./hints";
import { Rich } from "./Rich";
import { EMPTY_PLAN } from "./text";
import { Tip } from "./Tip";

export function CanvasHint({
  tool,
  plan,
  selection,
  readOnly,
  shown,
  onHide,
}: {
  tool: string;
  plan: PlanDocument;
  selection: string[];
  readOnly: boolean;
  shown: boolean;
  onHide: () => void;
}) {
  const hint = shown ? hintFor({ tool, plan, selection, readOnly }) : null;
  return (
    <>
      {!readOnly && tool === "select" && isEmpty(plan) && (
        <Stack
          gap="xs"
          align="center"
          style={{
            position: "absolute",
            inset: 0,
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <Paper withBorder shadow="sm" p="md" maw={420}>
            <Text fw={600} mb={4}>
              {EMPTY_PLAN.title}
            </Text>
            <List size="sm" spacing={4}>
              {EMPTY_PLAN.steps.map((step) => (
                <List.Item key={step}>
                  <Rich text={step} />
                </List.Item>
              ))}
            </List>
            <Text size="sm" c="dimmed" mt="xs">
              <Rich text={EMPTY_PLAN.more} />
            </Text>
          </Paper>
        </Stack>
      )}
      {hint && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            // Above the list of sheets, which sits in the bottom left corner.
            bottom: 44,
            display: "flex",
            justifyContent: "center",
            padding: "0 12px",
            pointerEvents: "none",
          }}
        >
          <Paper
            withBorder
            shadow="sm"
            py={6}
            pl="sm"
            pr={6}
            maw={640}
            role="status"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              pointerEvents: "auto",
            }}
          >
            <Text size="sm">
              <Rich text={hint} />
            </Text>
            <Tip label="Hide hints" help="Turn them back on in Help.">
              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                aria-label="Hide hints"
                onClick={onHide}
                style={{ flexShrink: 0 }}
              >
                <IconX size={14} />
              </ActionIcon>
            </Tip>
          </Paper>
        </div>
      )}
    </>
  );
}
