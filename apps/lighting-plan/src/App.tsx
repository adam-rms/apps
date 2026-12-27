import { useEffect, useRef, useState } from "react";
import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Center,
  FileButton,
  Group,
  Loader,
  Menu,
  Modal,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconCopy,
  IconDots,
  IconPencil,
  IconPlus,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react";
import { adamrms, AdamRMSError, errorMessage } from "./bridge";
import {
  copyName,
  deletePlan,
  duplicatePlan,
  loadPlans,
  ownPictures,
  renamePlan,
  savePicture,
  savePlan,
  type LoadedPlan,
  type UnreadablePlan,
} from "./data";
import {
  importLxxplot,
  PlotFormatError,
  XmlParseError,
} from "./exchange/lxxplot";
import { newPlan } from "./model";
import { Editor } from "./canvas/Editor";
import { planFromVenuePlan } from "./adamrms";
import { LIST_TIPS, Tip } from "./help";
import { planLinks, revokeLink, type PlanLink } from "./share/links";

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

  /** Plans saved here that this page can't open. */
  const [unreadable, setUnreadable] = useState<UnreadablePlan[]>([]);
  const reload = () => {
    const found: UnreadablePlan[] = [];
    return loadPlans(undefined, found).then((loaded) => {
      setPlans(loaded);
      setUnreadable(found);
    });
  };

  useEffect(() => {
    reload().catch((e) => setError(errorMessage(e)));
    if (storage.venueFiles === "read")
      loadPlans("venue").then(setVenuePlans, () => undefined);
  }, []);

  // Back at the list, by the Plans button or the browser's Back: someone else, or an AI tool,
  // may have changed a plan while one was open.
  const wasOpen = useRef(false);
  /** The editor's last save, so the list isn't read again before it lands. */
  const lastSave = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (wasOpen.current && !openId)
      lastSave.current.then(reload).catch(() => undefined);
    wasOpen.current = !!openId;
  }, [openId]);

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

  /** The plan being renamed, and the name typed for it so far. */
  const [renaming, setRenaming] = useState<{
    loaded: LoadedPlan;
    name: string;
  } | null>(null);
  /** The plan the member is asked about deleting, with its public links, which stop with it. */
  const [deleting, setDeleting] = useState<{
    loaded: LoadedPlan;
    links: PlanLink[];
  } | null>(null);
  const [working, setWorking] = useState(false);

  /** Runs a change to one plan, and reads the list again if someone else changed the plan first. */
  const change = async (failed: string, run: () => Promise<void>) => {
    setWorking(true);
    try {
      await run();
      return true;
    } catch (e) {
      const conflict = e instanceof AdamRMSError && e.code === "CONFLICT";
      if (conflict) await reload().catch(() => undefined);
      notifications.show({
        color: "red",
        message: conflict
          ? `${failed} Someone changed it while this list was open. The list now shows their changes, so try again.`
          : `${failed} ${errorMessage(e)}`,
      });
      return false;
    } finally {
      setWorking(false);
    }
  };

  const rename = async () => {
    if (!renaming) return;
    const name = renaming.name.trim();
    const done = await change("Couldn't rename the plan.", async () => {
      const renamed = await renamePlan(renaming.loaded, name);
      setPlans((all) =>
        (all ?? []).map((x) => (x.plan.id === renamed.plan.id ? renamed : x)),
      );
    });
    if (done) setRenaming(null);
  };

  const duplicate = (loaded: LoadedPlan) =>
    change("Couldn't duplicate the plan.", async () => {
      const copy = await duplicatePlan(
        loaded,
        copyName(
          loaded.plan.name,
          (plans ?? []).map(({ plan }) => plan.name),
        ),
      );
      setPlans((all) => [...(all ?? []), copy]);
    });

  /** Finds the plan's public links, then asks before deleting it. */
  const askToDelete = (loaded: LoadedPlan) =>
    change("Couldn't check the plan's public links.", async () => {
      const { publicLinks, storage } = adamrms().context;
      const links =
        publicLinks && storage.app !== "none"
          ? (await planLinks(loaded.plan.id)).filter(
              (link) => link.state !== "REVOKED",
            )
          : [];
      setDeleting({ loaded, links });
    });

  const remove = async () => {
    if (!deleting) return;
    const { loaded, links } = deleting;
    await change("Couldn't delete the plan.", async () => {
      // Links first: if one can't be revoked the plan stays, so it can still be revoked from Share.
      for (const link of links) await revokeLink(link);
      await deletePlan(
        loaded,
        // A plan that can't be opened may draw the same pictures, so they're kept.
        unreadable.length
          ? []
          : ownPictures(
              loaded.plan,
              (plans ?? [])
                .filter((x) => x.plan.id !== loaded.plan.id)
                .map((x) => x.plan),
            ),
      );
      setPlans((all) =>
        (all ?? []).filter((x) => x.plan.id !== loaded.plan.id),
      );
    });
    setDeleting(null);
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
        onSaved={(current) =>
          setPlans((all) =>
            (all ?? []).map((x) =>
              x.plan.id === current.plan.id ? current : x,
            ),
          )
        }
        onLeaving={(saving) => {
          lastSave.current = saving;
        }}
        onClose={() => open(null)}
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
      {unreadable.length > 0 && (
        <Alert
          color="yellow"
          title={
            unreadable.length === 1
              ? "1 plan here can't be opened"
              : `${unreadable.length} plans here can't be opened`
          }
        >
          {unreadable.map(({ name }) => name).join(", ")}.{" "}
          {unreadable.some(({ reason }) => reason === "NEWER_VERSION")
            ? "Reload the page to get the newest version of the lighting plan App, which may open them. "
            : ""}
          Nothing has been deleted: each is still a file on this{" "}
          {onLocation ? "location" : "project"}.
        </Alert>
      )}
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
              {canWrite && <Table.Th w={1} />}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {plans.map((loaded) => {
              const { plan } = loaded;
              return (
                <Table.Tr key={plan.id}>
                  <Table.Td>
                    <Anchor component="button" onClick={() => open(plan.id)}>
                      {plan.name}
                    </Anchor>
                  </Table.Td>
                  <Table.Td>{plan.fixtures.length}</Table.Td>
                  <Table.Td>1:{plan.page.scale}</Table.Td>
                  {canWrite && (
                    <Table.Td>
                      <Menu position="bottom-end">
                        <Menu.Target>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`Actions for ${plan.name}`}
                            disabled={working}
                          >
                            <IconDots size={16} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item
                            leftSection={<IconPencil size={16} />}
                            onClick={() =>
                              setRenaming({ loaded, name: plan.name })
                            }
                          >
                            Rename plan
                          </Menu.Item>
                          <Menu.Item
                            leftSection={<IconCopy size={16} />}
                            onClick={() => void duplicate(loaded)}
                          >
                            Duplicate plan
                          </Menu.Item>
                          <Menu.Item
                            color="red"
                            leftSection={<IconTrash size={16} />}
                            onClick={() => void askToDelete(loaded)}
                          >
                            Delete plan
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  )}
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      )}
      <Modal
        opened={!!renaming}
        onClose={() => setRenaming(null)}
        title="Rename plan"
        centered
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void rename();
          }}
        >
          <Stack gap="sm">
            <TextInput
              label="Name"
              data-autofocus
              maxLength={200}
              value={renaming?.name ?? ""}
              onChange={(event) =>
                setRenaming(
                  (current) =>
                    current && { ...current, name: event.currentTarget.value },
                )
              }
            />
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setRenaming(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                loading={working}
                disabled={!renaming?.name.trim()}
              >
                Save
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
      <Modal
        opened={!!deleting}
        onClose={() => setDeleting(null)}
        title={`Delete "${deleting?.loaded.plan.name ?? ""}"?`}
        centered
      >
        <Stack gap="sm">
          <Text size="sm">
            The plan moves to the trash in Files, where it can be restored for
            30 days. Pictures that only this plan uses go with it.
          </Text>
          {!!deleting?.links.length && (
            <Text size="sm">
              {deleting.links.length === 1
                ? "Its public link stops working at once, and stays off if the plan is restored."
                : `Its ${deleting.links.length} public links stop working at once, and stay off if the plan is restored.`}
            </Text>
          )}
          <Text size="sm" c="dimmed">
            Anyone who has the plan open is told when they next change it, and
            can save what they have as a new plan.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button color="red" loading={working} onClick={() => void remove()}>
              Delete plan
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
