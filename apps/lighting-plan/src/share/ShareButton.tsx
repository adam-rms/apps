// The editor's Share button: a plan's public links, and the form that makes one.
import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Divider,
  Group,
  Loader,
  Modal,
  Paper,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconLinkOff, IconRefresh, IconShare } from "@tabler/icons-react";
import { adamrms, errorMessage } from "../bridge";
import { Tip } from "../help";
import type { PlanDocument } from "../model";
import {
  canShare,
  createLink,
  planLinks,
  reissueLink,
  revokeLink,
  type PlanLink,
} from "./links";

const DAY = 24 * 60 * 60 * 1000;
const EXPIRY = [
  { value: "7", label: "In 7 days" },
  { value: "30", label: "In 30 days" },
  { value: "90", label: "In 90 days" },
  { value: "365", label: "In a year" },
  { value: "never", label: "Never" },
];

const when = (iso: string) =>
  new Date(iso).toLocaleString(adamrms().context.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

/**
 * Shown only where AdamRMS has public links and the member may create them. `plan` is the plan
 * as it is in the editor now: that's what a new link, or an updated one, shows.
 */
export function ShareButton({ plan }: { plan: PlanDocument }) {
  const [opened, setOpened] = useState(false);
  if (!canShare()) return null;
  return (
    <>
      <Tip
        label="Share"
        help="Makes a link that lets anyone who has it see this plan without signing in, such as a venue or a touring crew. They can't change it."
      >
        <Button
          variant="default"
          leftSection={<IconShare size={16} />}
          onClick={() => setOpened(true)}
          style={{ flexShrink: 0 }}
        >
          Share
        </Button>
      </Tip>
      <Modal
        opened={opened}
        onClose={() => setOpened(false)}
        title={`Share ${plan.name}`}
        size="lg"
      >
        {opened && <ShareLinks plan={plan} />}
      </Modal>
    </>
  );
}

function ShareLinks({ plan }: { plan: PlanDocument }) {
  const [links, setLinks] = useState<PlanLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState("30");
  const [paperwork, setPaperwork] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    planLinks(plan.id).then(setLinks, (e) => setError(errorMessage(e)));
  }, [plan.id]);

  const run = async (
    what: string,
    failed: string,
    work: () => Promise<void>,
  ) => {
    setBusy(what);
    try {
      await work();
    } catch (e) {
      notifications.show({
        color: "red",
        message: `${failed} ${errorMessage(e)}`,
      });
    } finally {
      setBusy(null);
    }
  };

  const create = () =>
    run("create", "Couldn't create the link.", async () => {
      const link = await createLink(plan, {
        name: name.trim(),
        paperwork,
        expiresAt:
          expiry === "never"
            ? null
            : new Date(Date.now() + Number(expiry) * DAY).toISOString(),
      });
      if (!link) return;
      setLinks((all) => [link, ...(all ?? [])]);
      setName("");
    });

  const update = (link: PlanLink) =>
    run(link.uuid, "Couldn't update the link.", async () => {
      const updated = await reissueLink(plan, link);
      setLinks((all) =>
        (all ?? []).map((x) => (x.uuid === link.uuid ? updated : x)),
      );
      notifications.show({
        color: "green",
        message: "Link updated. It now shows the plan as it is.",
      });
    });

  const revoke = (link: PlanLink) =>
    run(link.uuid, "Couldn't revoke the link.", async () => {
      await revokeLink(link);
      setLinks((all) => (all ?? []).filter((x) => x.uuid !== link.uuid));
      setRevoking(null);
      notifications.show({ color: "green", message: "Link revoked." });
    });

  return (
    <Stack>
      <Text size="sm">
        A public link lets anyone who has it see this plan without an AdamRMS
        account, such as a venue or a touring crew. They can look round it and
        download it as a PDF. They can&apos;t change it, and they see nothing
        else in AdamRMS.
      </Text>
      <Text size="sm">
        A link shows a copy of the plan as it is when you create the link.
        Later changes don&apos;t show until you choose Update link.
      </Text>

      {error && <Alert color="red">{error}</Alert>}
      {!links && !error && <Loader size="sm" />}
      {links?.length === 0 && <Text size="sm">No public links yet.</Text>}
      {links?.map((link) => (
        <Paper key={link.uuid} withBorder p="sm">
          <Stack gap={6}>
            <Group justify="space-between" wrap="nowrap" align="start">
              <Text fw={600} size="sm" style={{ overflowWrap: "anywhere" }}>
                {link.name}
              </Text>
              {revoking !== link.uuid && (
                <Group gap="xs" wrap="nowrap">
                  <Button
                    size="xs"
                    variant="default"
                    leftSection={<IconRefresh size={14} />}
                    loading={busy === link.uuid}
                    disabled={busy !== null || link.state !== "ACTIVE"}
                    onClick={() => update(link)}
                  >
                    Update link
                  </Button>
                  <Button
                    size="xs"
                    variant="default"
                    leftSection={<IconLinkOff size={14} />}
                    disabled={busy !== null}
                    onClick={() => setRevoking(link.uuid)}
                  >
                    Revoke link
                  </Button>
                </Group>
              )}
            </Group>
            <Text size="xs">
              Shows the plan as it was on {when(link.issuedAt)},{" "}
              {link.paperwork ? "with" : "without"} the paperwork.
            </Text>
            <Text size="xs">
              {link.state === "EXPIRED"
                ? `Expired on ${when(link.expiresAt!)}.`
                : link.expiresAt
                  ? `Expires on ${when(link.expiresAt)}.`
                  : "Doesn't expire."}{" "}
              {link.lastOpenedAt
                ? `Last opened on ${when(link.lastOpenedAt)}.`
                : "Not opened yet."}
            </Text>
            {revoking === link.uuid && (
              <Group gap="xs">
                <Text size="sm" style={{ flex: 1 }}>
                  Revoke &quot;{link.name}&quot;? It stops working at once for
                  everyone who has it.
                </Text>
                <Button
                  size="xs"
                  color="red"
                  loading={busy === link.uuid}
                  onClick={() => revoke(link)}
                >
                  Revoke link
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  disabled={busy !== null}
                  onClick={() => setRevoking(null)}
                >
                  Cancel
                </Button>
              </Group>
            )}
          </Stack>
        </Paper>
      ))}

      <Divider label="New public link" labelPosition="left" />
      <TextInput
        label="Name"
        description="Who the link is for, so you can tell your links apart. For example: Larkmoor Hall crew."
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.currentTarget.value)}
      />
      <Select
        label="Expires"
        description="The link stops working then. You can revoke it sooner."
        allowDeselect={false}
        data={EXPIRY}
        value={expiry}
        onChange={(value) => value && setExpiry(value)}
      />
      <Switch
        label="Include the paperwork"
        description="The fixture table and reports. Without it, people see only what's drawn on the plan."
        checked={paperwork}
        onChange={(e) => setPaperwork(e.currentTarget.checked)}
      />
      <Group justify="space-between">
        <Text size="xs" style={{ flex: 1 }}>
          AdamRMS shows the link&apos;s address once, when it&apos;s created.
        </Text>
        <Button
          leftSection={<IconShare size={16} />}
          loading={busy === "create"}
          disabled={!name.trim() || busy !== null}
          onClick={create}
        >
          Create public link
        </Button>
      </Group>
    </Stack>
  );
}
