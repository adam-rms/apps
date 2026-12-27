import { useEffect, useRef, useState } from "react";
import { Alert, Button, Group, Stack, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowLeft,
} from "@tabler/icons-react";
import { adamrms, AdamRMSError, errorMessage } from "../bridge";
import { savePlan, type LoadedPlan } from "../data";
import type { PlanDocument } from "../model";
import { Paperwork } from "./Paperwork";
import { readLayouts, type ReportLayout } from "./reports";

/** The App's own value that holds the organisation's custom report layouts. */
const LAYOUTS_KEY = "report-layouts";
const SAVE_AFTER_MS = 3000;

/**
 * A plan's paperwork on a page of its own, opened from the list of plans. It keeps the open
 * plan, its undo steps and its saving itself. Once the editor holds the open plan, the editor
 * shows <Paperwork> beside the drawing and this isn't needed.
 */
export function PaperworkPage({
  loaded,
  onClose,
}: {
  loaded: LoadedPlan;
  /** Called with the plan as it now is, once it's saved. */
  onClose: (loaded: LoadedPlan) => void;
}) {
  const { context, storage, ui } = adamrms();
  const [history, setHistory] = useState({
    past: [] as PlanDocument[],
    plan: loaded.plan,
    future: [] as PlanDocument[],
  });
  const { plan } = history;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [layouts, setLayouts] = useState<ReportLayout[]>([]);
  const layoutsVersion = useRef<number | null>(null);
  const canSaveLayouts = context.storage.app === "read-write";

  const file = useRef(loaded.file);
  const savedPlan = useRef(loaded.plan);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const [state, setState] = useState<"saved" | "unsaved" | "conflict">("saved");

  /** Saves the newest plan, after any save already on its way. */
  const save = (next: PlanDocument) => {
    saving.current = saving.current.then(async () => {
      if (next === savedPlan.current) return;
      try {
        file.current = await savePlan(next, file.current);
        savedPlan.current = next;
        setState((state) => (state === "conflict" ? state : "saved"));
        void ui.unsaved(false);
      } catch (error) {
        if (error instanceof AdamRMSError && error.code === "CONFLICT")
          setState("conflict");
        else
          notifications.show({
            color: "red",
            message: `Couldn't save the plan. ${errorMessage(error)}`,
          });
      }
    });
    return saving.current;
  };

  useEffect(() => {
    if (plan === savedPlan.current) return;
    setState((state) => (state === "conflict" ? state : "unsaved"));
    void ui.unsaved(true);
    const timer = setTimeout(() => save(plan), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [plan]);

  useEffect(() => {
    if (!context.storage.app) return;
    storage.app.get(LAYOUTS_KEY).then(
      (stored) => {
        layoutsVersion.current = stored.version;
        setLayouts(readLayouts(stored.value));
      },
      () => undefined,
    );
  }, []);

  const saveLayouts = async (next: ReportLayout[]) => {
    const before = layouts;
    setLayouts(next);
    try {
      const { version } = await storage.app.put(LAYOUTS_KEY, next, {
        ifVersion: layoutsVersion.current,
      });
      layoutsVersion.current = version;
    } catch (error) {
      setLayouts(before);
      notifications.show({
        color: "red",
        message:
          error instanceof AdamRMSError && error.code === "CONFLICT"
            ? "Someone else changed the custom reports. Reload the page, then try again."
            : `Couldn't save the custom report. ${errorMessage(error)}`,
      });
    }
  };

  const undo = () =>
    setHistory(({ past, plan, future }) =>
      past.length
        ? {
            past: past.slice(0, -1),
            plan: past.at(-1)!,
            future: [plan, ...future],
          }
        : { past, plan, future },
    );
  const redo = () =>
    setHistory(({ past, plan, future }) =>
      future.length
        ? { past: [...past, plan], plan: future[0], future: future.slice(1) }
        : { past, plan, future },
    );

  return (
    <Stack p="md">
      <Group justify="space-between">
        <Group>
          <Button
            variant="subtle"
            leftSection={<IconArrowLeft size={16} />}
            onClick={async () => {
              await save(plan);
              onClose({ plan: savedPlan.current, file: file.current });
            }}
          >
            Lighting plans
          </Button>
          <Title order={3}>{plan.name}</Title>
        </Group>
        {context.canWriteFiles && (
          <Group>
            <Text size="sm" c="dimmed">
              {state === "saved"
                ? "Saved"
                : state === "unsaved"
                  ? "Saving…"
                  : ""}
            </Text>
            <Button
              variant="default"
              leftSection={<IconArrowBackUp size={16} />}
              disabled={history.past.length === 0}
              onClick={undo}
            >
              Undo
            </Button>
            <Button
              variant="default"
              leftSection={<IconArrowForwardUp size={16} />}
              disabled={history.future.length === 0}
              onClick={redo}
            >
              Redo
            </Button>
          </Group>
        )}
      </Group>
      {state === "conflict" && (
        <Alert color="red" title="This plan was changed somewhere else">
          Someone saved this plan after it was opened here, so changes made here
          can't be saved over theirs. Reload the page to get their version, then
          make the changes again.
        </Alert>
      )}
      <Paperwork
        plan={plan}
        onChange={(next) =>
          setHistory(({ past, plan }) => ({
            past: [...past, plan],
            plan: next,
            future: [],
          }))
        }
        selectedIds={selectedIds}
        onSelect={setSelectedIds}
        readOnly={!context.canWriteFiles || state === "conflict"}
        layouts={layouts}
        onLayoutsChange={canSaveLayouts ? saveLayouts : undefined}
      />
    </Stack>
  );
}
