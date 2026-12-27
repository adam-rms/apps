import { useEffect, useState } from "react";
import {
  Alert,
  Anchor,
  Button,
  Center,
  FileButton,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCopy, IconPlus, IconUpload } from "@tabler/icons-react";
import { adamrms, errorMessage } from "./bridge";
import { loadPlans, savePicture, savePlan, type LoadedPlan } from "./data";
import {
  importLxxplot,
  PlotFormatError,
  XmlParseError,
} from "./exchange/lxxplot";
import { newPlan } from "./model";
import { Editor } from "./canvas/Editor";
import { planFromVenuePlan } from "./adamrms";
import { LIST_TIPS, Tip } from "./help";

/**
 * The record's plans: a project's, or on a location the venue's own, such as its house rig. This
 * is the App's shell. It connects to AdamRMS, lists the plans saved on the record and makes new
 * ones, on a project from one of its venue's. A plan opens in the editor (src/canvas).
 */
export default function App() {
  const [plans, setPlans] = useState<LoadedPlan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [venuePlans, setVenuePlans] = useState<LoadedPlan[]>([]);
  /** The id of the plan open in the editor, kept in the page's path so Back closes it. */
  const [openId, setOpenId] = useState<string | null>(
    adamrms().context.path.replace(/^\//, "") || null,
  );
  const { canWriteFiles: canWrite, record, storage } = adamrms().context;
  const onLocation = record.type === "location";

  useEffect(() => {
    loadPlans().then(setPlans, (e) => setError(errorMessage(e)));
    if (storage.venueFiles === "read")
      loadPlans("venue").then(setVenuePlans, () => undefined);
  }, []);

  useEffect(
    () =>
      adamrms().onPath((path) => setOpenId(path.replace(/^\//, "") || null)),
    [],
  );
  const open = (id: string | null) => {
    setOpenId(id);
    void adamrms().navigate(id ? `/${id}` : "/");
  };

  const create = async (from?: LoadedPlan) => {
    setCreating(true);
    try {
      const plan = from
        ? planFromVenuePlan(from.plan, from.plan.name)
        : newPlan(`Lighting plan ${(plans?.length ?? 0) + 1}`);
      const file = await savePlan(plan, null);
      setPlans((current) => [...(current ?? []), { plan, file }]);
    } catch (e) {
      notifications.show({
        color: "red",
        message: `Couldn't create the plan. ${errorMessage(e)}`,
      });
    } finally {
      setCreating(false);
    }
  };

  /** Opens a plan file drawn elsewhere as a new plan here. Its pictures are saved as files beside it. */
  const importPlan = async (chosen: File | null) => {
    if (!chosen) return;
    setCreating(true);
    try {
      const name = chosen.name.replace(/\.[^.]+$/, "");
      const { plan, pendingBackdrops, warnings } = importLxxplot(
        await chosen.text(),
        { name },
      );
      for (const [index, picture] of pendingBackdrops.entries()) {
        const fileUuid = await savePicture(
          `${name} drawing ${index + 1}`,
          picture.type,
          picture.base64,
        );
        plan.backdrops.push({
          ...picture.backdrop,
          file: { on: "project", fileUuid },
        });
      }
      const file = await savePlan(plan, null);
      setPlans((current) => [...(current ?? []), { plan, file }]);
      notifications.show({
        color: warnings.length ? "yellow" : "green",
        autoClose: warnings.length ? false : undefined,
        title: "Plan imported.",
        message: [
          `${plan.fixtures.length} ${plan.fixtures.length === 1 ? "fixture" : "fixtures"} on ${plan.positions.length} ${plan.positions.length === 1 ? "position" : "positions"}.`,
          ...warnings,
        ].join(" "),
      });
    } catch (e) {
      const notAPlan =
        e instanceof PlotFormatError || e instanceof XmlParseError;
      notifications.show({
        color: "red",
        message: notAPlan
          ? "Couldn't import the plan. Choose a .lxxplot file that opens in the program that made it."
          : `Couldn't import the plan. ${errorMessage(e)}`,
      });
    } finally {
      setCreating(false);
    }
  };

  if (error)
    return (
      <Alert color="red" title="Couldn't load the lighting plans" m="md">
        {error}
      </Alert>
    );
  if (!plans)
    return (
      <Center h={200}>
        <Loader />
      </Center>
    );

  const opened = plans.find(({ plan }) => plan.id === openId);
  if (opened)
    return (
      <Editor
        key={opened.plan.id}
        loaded={opened}
        readOnly={!canWrite}
        onClose={(current) => {
          setPlans((all) =>
            (all ?? []).map((x) =>
              x.plan.id === current.plan.id ? current : x,
            ),
          );
          open(null);
          // Someone else, or an AI tool, may have changed a plan while this one was open.
          loadPlans().then(setPlans, () => undefined);
        }}
      />
    );

  return (
    <Stack p="md">
      <Group justify="space-between">
        <Title order={3}>Lighting plans</Title>
        {canWrite && (
          <Group>
            {venuePlans.map((venuePlan) => (
              <Tip
                key={venuePlan.plan.id}
                label={`Start from ${venuePlan.plan.name}`}
                help={LIST_TIPS.startFrom}
              >
                <Button
                  variant="default"
                  leftSection={<IconCopy size={16} />}
                  disabled={creating}
                  onClick={() => create(venuePlan)}
                >
                  Start from {venuePlan.plan.name}
                </Button>
              </Tip>
            ))}
            <FileButton
              key={plans.length}
              accept=".lxxplot"
              onChange={importPlan}
            >
              {(props) => (
                <Tip label="Import plan" help={LIST_TIPS.import}>
                  <Button
                    {...props}
                    variant="default"
                    leftSection={<IconUpload size={16} />}
                    disabled={creating}
                  >
                    Import plan
                  </Button>
                </Tip>
              )}
            </FileButton>
            <Tip label="New plan" help={LIST_TIPS.new}>
              <Button
                leftSection={<IconPlus size={16} />}
                loading={creating}
                onClick={() => create()}
              >
                New plan
              </Button>
            </Tip>
          </Group>
        )}
      </Group>
      {plans.length === 0 ? (
        <Text c="dimmed">
          {onLocation
            ? "No lighting plans yet. A plan saved here, such as the venue's house rig, can start the plan for any project at this location."
            : `No lighting plans yet. A plan shows what hangs where for this project, and makes its paperwork.${
                canWrite
                  ? " Choose New plan to draw one, or Import plan if you already have one as a .lxxplot file."
                  : ""
              }`}
        </Text>
      ) : (
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Name</Table.Th>
              <Table.Th>Fixtures</Table.Th>
              <Table.Th>Scale</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {plans.map(({ plan }) => (
              <Table.Tr key={plan.id}>
                <Table.Td>
                  <Anchor component="button" onClick={() => open(plan.id)}>
                    {plan.name}
                  </Anchor>
                </Table.Td>
                <Table.Td>{plan.fixtures.length}</Table.Td>
                <Table.Td>1:{plan.page.scale}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}
