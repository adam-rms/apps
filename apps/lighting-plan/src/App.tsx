import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCopy, IconPlus, IconTable } from "@tabler/icons-react";
import { adamrms, errorMessage } from "./bridge";
import { loadPlans, savePlan, type LoadedPlan } from "./data";
import { newPlan, uid } from "./model";
import { PaperworkPage } from "./paperwork/PaperworkPage";

/**
 * The record's plans: a project's, or on a location the venue's own, such as its house rig. This
 * is the App's shell. It connects to AdamRMS, lists the plans saved on the record and makes new
 * ones, on a project from one of its venue's. The editor itself opens from here once it's built.
 */
export default function App() {
  const [plans, setPlans] = useState<LoadedPlan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [venuePlans, setVenuePlans] = useState<LoadedPlan[]>([]);
  const [paperworkFor, setPaperworkFor] = useState<string | null>(null);
  const { canWriteFiles: canWrite, record, storage } = adamrms().context;
  const onLocation = record.type === "location";

  useEffect(() => {
    loadPlans().then(setPlans, (e) => setError(errorMessage(e)));
    if (storage.venueFiles === "read")
      loadPlans("venue").then(setVenuePlans, () => undefined);
  }, []);

  const create = async (from?: LoadedPlan) => {
    setCreating(true);
    try {
      const plan = from
        ? { ...from.plan, id: uid() }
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

  const paperwork = plans.find(({ plan }) => plan.id === paperworkFor);
  if (paperwork)
    return (
      <PaperworkPage
        loaded={paperwork}
        onClose={(saved) => {
          setPlans(plans.map((old) => (old === paperwork ? saved : old)));
          setPaperworkFor(null);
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
              <Button
                key={venuePlan.plan.id}
                variant="default"
                leftSection={<IconCopy size={16} />}
                disabled={creating}
                onClick={() => create(venuePlan)}
              >
                Start from {venuePlan.plan.name}
              </Button>
            ))}
            <Button
              leftSection={<IconPlus size={16} />}
              loading={creating}
              onClick={() => create()}
            >
              New plan
            </Button>
          </Group>
        )}
      </Group>
      {plans.length === 0 ? (
        <Text c="dimmed">
          {onLocation
            ? "No lighting plans yet. A plan saved here, such as the venue's house rig, can start the plan for any project at this location."
            : "No lighting plans yet. A plan is saved with the project's files."}
        </Text>
      ) : (
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Name</Table.Th>
              <Table.Th>Fixtures</Table.Th>
              <Table.Th>Scale</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {plans.map(({ plan }) => (
              <Table.Tr key={plan.id}>
                <Table.Td>{plan.name}</Table.Td>
                <Table.Td>{plan.fixtures.length}</Table.Td>
                <Table.Td>1:{plan.page.scale}</Table.Td>
                <Table.Td ta="right">
                  <Button
                    variant="default"
                    size="xs"
                    leftSection={<IconTable size={16} />}
                    onClick={() => setPaperworkFor(plan.id)}
                  >
                    Open paperwork
                  </Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}
