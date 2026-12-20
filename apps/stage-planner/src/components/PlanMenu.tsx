import { useState } from "react";
import {
  Button,
  Menu,
  Modal,
  Stack,
  TextInput,
  Textarea,
  Group,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import {
  IconChevronDown,
  IconCopy,
  IconEdit,
  IconFilePlus,
  IconTrash,
  IconCheck,
} from "@tabler/icons-react";
import {
  activePlan,
  deletePlan,
  duplicatePlan,
  newPlan,
  openPlan,
  renamePlan,
  useStore,
} from "../store";

function RenameModal({
  opened,
  onClose,
}: {
  opened: boolean;
  onClose: () => void;
}) {
  const plan = useStore((s) => activePlan(s.project));
  const [name, setName] = useState(plan.name);
  const [notes, setNotes] = useState(plan.notes);
  return (
    <Modal opened={opened} onClose={onClose} title="Plan name and notes">
      <Stack gap="sm">
        <TextInput
          label="Name"
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          data-autofocus
        />
        <Textarea
          label="Notes"
          description="Shown on the build sheet"
          autosize
          minRows={2}
          value={notes}
          onChange={(e) => setNotes(e.currentTarget.value)}
        />
        <Group justify="flex-end">
          <Button
            onClick={() => {
              renamePlan(plan.id, { name: name.trim() || plan.name, notes });
              onClose();
            }}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export function PlanMenu() {
  const project = useStore((s) => s.project);
  const plan = activePlan(project);
  const [renaming, setRenaming] = useState(false);
  const readOnly = useStore((s) => s.readOnly);

  const confirmDelete = () =>
    modals.openConfirmModal({
      title: `Delete “${plan.name}”?`,
      children: "Its file is deleted from the project. This can't be undone.",
      labels: { confirm: "Delete", cancel: "Cancel" },
      confirmProps: { color: "red" },
      onConfirm: () => void deletePlan(plan.id),
    });

  return (
    <>
      <Menu shadow="md" width={300} position="bottom-start">
        <Menu.Target>
          <Button
            variant="default"
            rightSection={<IconChevronDown size={14} />}
            maw={340}
            styles={{ label: { overflow: "hidden", textOverflow: "ellipsis" } }}
          >
            {plan.name}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>Plans</Menu.Label>
          {project.plans.map((p) => (
            <Menu.Item
              key={p.id}
              onClick={() => openPlan(p.id)}
              leftSection={
                p.id === plan.id ? (
                  <IconCheck size={14} />
                ) : (
                  <span style={{ width: 14 }} />
                )
              }
            >
              {p.name}
            </Menu.Item>
          ))}
          {!readOnly && (
            <>
              <Menu.Divider />
              <Menu.Item
                leftSection={<IconFilePlus size={14} />}
                onClick={() => newPlan(`Plan ${project.plans.length + 1}`)}
              >
                New plan
              </Menu.Item>
              <Menu.Item
                leftSection={<IconEdit size={14} />}
                onClick={() => setRenaming(true)}
              >
                Name and notes…
              </Menu.Item>
              <Menu.Item
                leftSection={<IconCopy size={14} />}
                onClick={() => duplicatePlan(plan.id)}
              >
                Duplicate plan
              </Menu.Item>
              <Menu.Item
                leftSection={<IconTrash size={14} />}
                color="red"
                onClick={confirmDelete}
              >
                Delete plan…
              </Menu.Item>
            </>
          )}
        </Menu.Dropdown>
      </Menu>
      {renaming && <RenameModal opened onClose={() => setRenaming(false)} />}
    </>
  );
}
