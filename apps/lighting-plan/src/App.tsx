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
import { IconPlus } from "@tabler/icons-react";
import { adamrms, errorMessage } from "./bridge";
import { loadPlans, savePlan, type LoadedPlan } from "./data";
import { newPlan } from "./model";

/**
 * The project's plans. This is the App's shell: it connects to AdamRMS, lists the plans saved on
 * the project and makes new ones. The editor itself opens from here once it's built.
 */
export default function App() {
  const [plans, setPlans] = useState<LoadedPlan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const canWrite = adamrms().context.canWriteFiles;

  useEffect(() => {
    loadPlans().then(setPlans, (e) => setError(errorMessage(e)));
  }, []);

  const create = async () => {
    setCreating(true);
    try {
      const plan = newPlan(`Lighting plan ${(plans?.length ?? 0) + 1}`);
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
      <Alert color="red" title="Couldn't load this project's plans" m="md">
        {error}
      </Alert>
    );
  if (!plans)
    return (
      <Center h={200}>
        <Loader />
      </Center>
    );

  return (
    <Stack p="md">
      <Group justify="space-between">
        <Title order={3}>Lighting plans</Title>
        {canWrite && (
          <Button
            leftSection={<IconPlus size={16} />}
            loading={creating}
            onClick={create}
          >
            New plan
          </Button>
        )}
      </Group>
      {plans.length === 0 ? (
        <Text c="dimmed">
          No lighting plans yet. A plan is saved with the project's files.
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
                <Table.Td>{plan.name}</Table.Td>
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
