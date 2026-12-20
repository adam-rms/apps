import { useEffect, useMemo } from "react";
import {
  ActionIcon,
  Alert,
  AppShell,
  Badge,
  Box,
  Button,
  Center,
  Group,
  Kbd,
  List,
  Loader,
  Modal,
  ScrollArea,
  SegmentedControl,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
  Tooltip,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconBox,
  IconCloudCheck,
  IconCloudUpload,
  IconEye,
  IconHelp,
  IconLayoutBoard,
} from "@tabler/icons-react";
import type { View } from "./types";
import {
  activePlan,
  redo,
  select,
  setTool,
  setView,
  undo,
  updatePlan,
  updatePrefs,
  useStore,
} from "./store";
import { analyse } from "./lib/analysis";
import { deleteIds, nudgeIds } from "./lib/edit";
import { PlanView } from "./components/PlanView";
import { Palette } from "./components/Palette";
import { SidePanel, rotateSelection } from "./components/SidePanel";
import { PlanMenu } from "./components/PlanMenu";
import { InventoryModal } from "./components/InventoryModal";
import { BuildSheet } from "./components/BuildSheet";
import { PartsView } from "./components/PartsView";

function SaveIndicator() {
  const s = useStore((st) => st.saveState);
  const readOnly = useStore((st) => st.readOnly);
  if (readOnly)
    return (
      <Tooltip label="You can look at these plans, but not change them.">
        <Badge variant="light" color="gray" leftSection={<IconEye size={12} />}>
          View only
        </Badge>
      </Tooltip>
    );
  if (s === "conflict")
    return (
      <Badge color="red" leftSection={<IconAlertTriangle size={12} />}>
        Changed by someone else
      </Badge>
    );
  if (s === "error")
    return (
      <Badge color="red" leftSection={<IconAlertTriangle size={12} />}>
        Not saved
      </Badge>
    );
  if (s === "saved")
    return (
      <Tooltip label="Each plan is saved as a file on the project.">
        <Badge
          variant="light"
          color="green"
          leftSection={<IconCloudCheck size={12} />}
        >
          Saved
        </Badge>
      </Tooltip>
    );
  return (
    <Badge
      variant="light"
      color="gray"
      leftSection={<IconCloudUpload size={12} />}
    >
      Saving…
    </Badge>
  );
}

function HelpModal({
  opened,
  onClose,
}: {
  opened: boolean;
  onClose: () => void;
}) {
  const rows: [string, React.ReactNode][] = [
    [
      "Undo / redo",
      <>
        <Kbd>Ctrl</Kbd>+<Kbd>Z</Kbd> / <Kbd>Ctrl</Kbd>+<Kbd>Shift</Kbd>+
        <Kbd>Z</Kbd>
      </>,
    ],
    [
      "Tools",
      <>
        <Kbd>P</Kbd> platforms · <Kbd>H</Kbd> handrails · <Kbd>S</Kbd> stairs
      </>,
    ],
    ["Rotate selection", <Kbd>R</Kbd>],
    [
      "Delete selection",
      <>
        <Kbd>Delete</Kbd> / <Kbd>Backspace</Kbd>
      </>,
    ],
    ["Nudge selection by one grid step", "Arrow keys"],
    [
      "Select several",
      <>
        <Kbd>Shift</Kbd>-click, or <Kbd>Shift</Kbd>-drag a box
      </>,
    ],
    [
      "Select all / none",
      <>
        <Kbd>Ctrl</Kbd>+<Kbd>A</Kbd> / <Kbd>Esc</Kbd>
      </>,
    ],
    [
      "Pan / zoom / fit",
      <>
        Drag empty space · mouse wheel · <Kbd>0</Kbd>
      </>,
    ],
  ];
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={<Title order={4}>How this works</Title>}
      size="lg"
    >
      <Stack gap="sm">
        <Text size="sm">
          The stage planner lays out a <b>Stairville Tour Stage</b> deck from
          the parts in your stock.
        </Text>
        <List type="ordered" size="sm" spacing={4}>
          <List.Item>
            <b>Stock</b>: choose which of your asset types is each Tour Stage
            part. Plans can only use what's in stock and free during the
            project, unless you turn on <i>Plan beyond our stock</i>.
          </List.Item>
          <List.Item>
            <b>Floor plan</b> (optional): add an image of the room on the Floor
            plan tab of the project's venue, and set its scale there. Then
            choose it under <i>Floor plan</i>, and the stage is drawn to scale
            on it.
          </List.Item>
          <List.Item>
            <b>Platforms</b>: click or drag them from the left, move them around
            and pick their legs (height) on the right.
          </List.Item>
          <List.Item>
            <b>Handrails</b>: pick a 2 m or 1 m handrail under <i>Rails</i>,
            then click edges. Open upstage edges{" "}
            <span style={{ color: "#e03131" }}>(red)</span> must be railed; open
            sides <span style={{ color: "#f08c00" }}>(amber)</span> are a
            warning. Above 80 cm every open edge needs rails.
          </List.Item>
          <List.Item>
            <b>Build sheet</b>: a printable pick list and step-by-step drawings
            for the people putting it up. <b>Parts</b> lists everything needed,
            what's short, and adds the parts to the project.
          </List.Item>
        </List>
        <Text size="sm">
          Each plan is saved as a file on the project, a few seconds after you
          stop changing it, so everyone working on the project sees it.
        </Text>
        <Table striped>
          <Table.Tbody>
            {rows.map(([x, y]) => (
              <Table.Tr key={x}>
                <Table.Td>
                  <Text size="sm">{x}</Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{y}</Text>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Text size="xs" c="dimmed">
          Connector counts (assembly clamps, self-levelling wedges, leg and
          handrail clamps) are estimates. Always follow the Tour Stage assembly
          instructions.
        </Text>
      </Stack>
    </Modal>
  );
}

export default function App() {
  const status = useStore((s) => s.status);
  const loadError = useStore((s) => s.loadError);
  if (status === "loading")
    return (
      <Center h="100dvh">
        <Loader />
      </Center>
    );
  if (status === "error")
    return (
      <Center h="100dvh" p="md">
        <Alert color="red" title="Couldn't open the plans" maw={480}>
          {loadError} Reload the page to try again.
        </Alert>
      </Center>
    );
  return <Planner />;
}

function Planner() {
  const project = useStore((s) => s.project);
  const view = useStore((s) => s.view);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const plan = activePlan(project);
  const a = useMemo(() => analyse(plan), [plan]);
  const [inventory, inv] = useDisclosure(false);
  const seenHelp = useStore((s) => s.prefs.seenHelp);
  const readOnly = useStore((s) => s.readOnly);
  const [help, helpH] = useDisclosure(!seenHelp && !readOnly);

  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement)?.closest(
          "input, textarea, select, [contenteditable]",
        )
      )
        return;
      const mod = e.ctrlKey || e.metaKey;
      const st = useStore.getState();
      const sel = st.selection;
      const pl = activePlan(st.project);
      const g = st.project.gridCm;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        select([...pl.platforms, ...pl.rails, ...pl.stairs].map((x) => x.id));
        return;
      }
      if (mod || st.view !== "design") return;
      const k = e.key.toLowerCase();
      if (k === "p" || k === "m") setTool("select");
      else if (k === "h") setTool("rail");
      else if (k === "s") setTool("stair");
      else if (k === "escape") select([]);
      else if (!sel.length) return;
      else if (k === "r") rotateSelection(st.project, pl, sel);
      else if (k === "delete" || k === "backspace") {
        e.preventDefault();
        updatePlan((p) => deleteIds(p, sel));
        select([]);
      } else if (k.startsWith("arrow")) {
        e.preventDefault();
        const d = {
          arrowleft: [-g, 0],
          arrowright: [g, 0],
          arrowup: [0, -g],
          arrowdown: [0, g],
        }[k] ?? [0, 0];
        const next = nudgeIds(pl, sel, d[0], d[1]);
        if (next) updatePlan(() => next);
        else
          notifications.show({
            color: "red",
            message: "Platforms can't overlap.",
          });
      }
    };
    window.addEventListener("keydown", kd);
    return () => window.removeEventListener("keydown", kd);
  }, []);

  const design = view === "design";
  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{
        width: { base: 230, lg: 290 },
        breakpoint: 0,
        collapsed: { desktop: !design, mobile: !design },
      }}
      aside={{
        width: { base: 250, lg: 320 },
        breakpoint: 0,
        collapsed: { desktop: !design, mobile: !design },
      }}
      padding={0}
    >
      <AppShell.Header className="no-print">
        <Group h="100%" px="sm" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <ThemeIcon size="lg" radius="md">
              <IconLayoutBoard size={20} />
            </ThemeIcon>
            <Stack gap={0} visibleFrom="md">
              <Text fw={700} lh={1.1}>
                Stage planner
              </Text>
              <Text size="xs" lh={1.1}>
                for the Stairville Tour Stage system
              </Text>
            </Stack>
            <PlanMenu />
            <SegmentedControl
              size="sm"
              value={view}
              onChange={(v) => setView(v as View)}
              data={[
                { value: "design", label: "Design" },
                { value: "build", label: "Build sheet" },
                { value: "parts", label: "Parts" },
              ]}
            />
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Button
              variant="default"
              leftSection={<IconBox size={16} />}
              onClick={inv.open}
            >
              Stock
            </Button>
            <Tooltip label="Undo (Ctrl+Z)">
              <ActionIcon
                variant="subtle"
                color="gray"
                size="lg"
                disabled={!canUndo}
                onClick={undo}
              >
                <IconArrowBackUp size={20} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Redo (Ctrl+Shift+Z)">
              <ActionIcon
                variant="subtle"
                color="gray"
                size="lg"
                disabled={!canRedo}
                onClick={redo}
              >
                <IconArrowForwardUp size={20} />
              </ActionIcon>
            </Tooltip>
            <SaveIndicator />
            <Tooltip label="Help">
              <ActionIcon
                variant="subtle"
                color="gray"
                size="lg"
                onClick={helpH.open}
              >
                <IconHelp size={20} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar className="no-print">
        <AppShell.Section grow component={ScrollArea} p="sm" type="auto">
          <Palette project={project} plan={plan} a={a} />
        </AppShell.Section>
        <AppShell.Section
          p="xs"
          style={{ borderTop: "1px solid var(--mantine-color-gray-3)" }}
        >
          <Text size="xs" ta="center">
            Not affiliated with Stairville.
          </Text>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Aside className="no-print">
        <SidePanel project={project} plan={plan} a={a} />
      </AppShell.Aside>

      <AppShell.Main
        h="100dvh"
        style={{ display: "flex", flexDirection: "column" }}
        className="print-scroll"
      >
        {design ? (
          <PlanView project={project} plan={plan} a={a} />
        ) : (
          <Box style={{ flex: 1, overflow: "auto" }} className="print-scroll">
            {view === "build" ? (
              <BuildSheet project={project} plan={plan} a={a} />
            ) : (
              <PartsView project={project} plan={plan} a={a} />
            )}
          </Box>
        )}
      </AppShell.Main>

      <InventoryModal opened={inventory} onClose={inv.close} />
      <HelpModal
        opened={help}
        onClose={() => {
          helpH.close();
          if (!seenHelp) updatePrefs({ seenHelp: true });
        }}
      />
    </AppShell>
  );
}
