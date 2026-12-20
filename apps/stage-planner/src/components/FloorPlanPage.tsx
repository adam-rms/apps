import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Center,
  FileButton,
  Group,
  Loader,
  NumberInput,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconPhotoPlus, IconTrash } from "@tabler/icons-react";
import { adamrms, AdamRMSError, errorMessage } from "../bridge";
import { compressFloorPlan } from "../storage";
import {
  deleteFloorPlan,
  loadFloorPlan,
  saveFloorPlanImage,
  saveFloorPlanRecord,
  type FloorPlanRecord,
  type LoadedFloorPlan,
} from "../data";

type Point = [number, number];

function withScale(
  record: FloorPlanRecord,
  a: Point,
  b: Point,
  metres: number,
): FloorPlanRecord {
  const px = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return {
    ...record,
    scaleLine: { a, b, metres },
    cmPerPx: px > 2 && metres > 0 ? (metres * 100) / px : record.cmPerPx,
  };
}

/**
 * The Floor plan tab on a location: an image of the room, and its scale. Every project whose venue
 * is this location can draw its stage plans on it.
 */
export function FloorPlanPage() {
  const readOnly = !adamrms().context.canWriteFiles;
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [floorPlan, setFloorPlan] = useState<LoadedFloorPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [first, setFirst] = useState<Point | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    loadFloorPlan()
      .then((loaded) => {
        setFloorPlan(loaded);
        setStatus("ready");
      })
      .catch((error) => {
        setLoadError(errorMessage(error));
        setStatus("error");
      });
  }, []);

  const fail = (title: string) => (error: unknown) =>
    notifications.show({
      color: "red",
      title,
      message:
        error instanceof AdamRMSError && error.code === "CONFLICT"
          ? "Someone else changed the floor plan. Reload the page to see their changes."
          : errorMessage(error),
    });

  const save = async (record: FloorPlanRecord) => {
    if (!floorPlan) return;
    setBusy(true);
    try {
      const file = await saveFloorPlanRecord(record, floorPlan.file);
      setFloorPlan({ ...floorPlan, record, file });
    } catch (error) {
      fail("Couldn't save the scale")(error);
    } finally {
      setBusy(false);
    }
  };

  const upload = async (picked: File | null) => {
    if (!picked) return;
    setBusy(true);
    try {
      const { blob, width, height } = await compressFloorPlan(picked);
      const imageFileUuid = await saveFloorPlanImage(blob);
      const record: FloorPlanRecord = {
        imageFileUuid,
        width,
        height,
        cmPerPx: null,
      };
      const file = await saveFloorPlanRecord(record, floorPlan?.file ?? null);
      // The old image isn't needed once the new one is saved.
      if (floorPlan)
        await adamrms()
          .files.delete(floorPlan.record.imageFileUuid)
          .catch(() => undefined);
      setFloorPlan({ record, file, image: URL.createObjectURL(blob) });
      setFirst(null);
    } catch (error) {
      fail("Couldn't add the floor plan")(error);
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    modals.openConfirmModal({
      title: "Delete the floor plan?",
      children: (
        <Text size="sm">
          Its image and scale are deleted from the location. Stage plans drawn
          on it show a plain grid instead.
        </Text>
      ),
      labels: { confirm: "Delete floor plan", cancel: "Cancel" },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        if (!floorPlan) return;
        try {
          await deleteFloorPlan(floorPlan);
          setFloorPlan(null);
        } catch (error) {
          fail("Couldn't delete the floor plan")(error);
        }
      },
    });

  if (status === "loading")
    return (
      <Center h="100dvh">
        <Loader />
      </Center>
    );
  if (status === "error")
    return (
      <Center h="100dvh" p="md">
        <Alert color="red" title="Couldn't open the floor plan" maw={480}>
          {loadError} Reload the page to try again.
        </Alert>
      </Center>
    );

  const addButton = (label: string) => (
    <FileButton
      onChange={(f) => void upload(f)}
      accept="image/png,image/jpeg,image/webp,image/gif"
    >
      {(props) => (
        <Button
          {...props}
          variant="default"
          leftSection={<IconPhotoPlus size={16} />}
          loading={busy}
        >
          {label}
        </Button>
      )}
    </FileButton>
  );

  if (!floorPlan)
    return (
      <Stack p="md" gap="sm" maw={640}>
        <Title order={4}>Floor plan</Title>
        <Text size="sm">No floor plan yet.</Text>
        <Text size="sm">
          Add an image of the room, such as a screenshot of the venue's plan,
          and set its scale. Then every project here can draw its stage on it,
          to scale.
        </Text>
        {readOnly ? (
          <Text size="sm">Ask an administrator to add one.</Text>
        ) : (
          <Group>{addButton("Add floor plan")}</Group>
        )}
      </Stack>
    );

  const { record } = floorPlan;
  const metres = record.scaleLine?.metres ?? 1;
  const toImage = (e: React.PointerEvent): Point => {
    const r = ref.current!.getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * record.width,
      ((e.clientY - r.top) / r.height) * record.height,
    ];
  };
  const onPoint = (e: React.PointerEvent) => {
    if (readOnly || busy) return;
    const p = toImage(e);
    if (!first) {
      setFirst(p);
      return;
    }
    void save(withScale(record, first, p, metres));
    setFirst(null);
  };
  const line = first && hover ? { a: first, b: hover } : record.scaleLine;
  const sw = Math.max(record.width, record.height) / 300;

  return (
    <Stack p="md" gap="sm">
      <Group justify="space-between" align="end">
        <Title order={4}>Floor plan</Title>
        {!readOnly && (
          <Group gap="xs" align="end">
            <NumberInput
              size="xs"
              label="Scale line length (m)"
              w={160}
              min={0.1}
              step={0.5}
              decimalScale={2}
              value={metres}
              disabled={!record.scaleLine || busy}
              onChange={(m) =>
                typeof m === "number" &&
                m > 0 &&
                record.scaleLine &&
                void save(
                  withScale(record, record.scaleLine.a, record.scaleLine.b, m),
                )
              }
            />
            {addButton("Replace image")}
            <Button
              variant="default"
              color="red"
              leftSection={<IconTrash size={16} />}
              onClick={remove}
            >
              Delete floor plan
            </Button>
          </Group>
        )}
      </Group>
      <Text size="sm">
        {first
          ? "Now choose the other end of the length you know."
          : record.cmPerPx
            ? `Scale set: 1 m is ${(100 / record.cmPerPx).toFixed(0)} pixels.${readOnly ? "" : " Choose two points to set it again."}`
            : readOnly
              ? "No scale yet, so projects can't draw on it."
              : "Choose both ends of something whose length you know, such as a wall or a scale bar, then enter its length in metres."}
      </Text>
      <Box
        style={{
          position: "relative",
          border: "1px solid var(--mantine-color-gray-3)",
        }}
      >
        <img
          src={floorPlan.image}
          style={{ display: "block", width: "100%" }}
          alt="Floor plan"
          draggable={false}
        />
        <svg
          ref={ref}
          viewBox={`0 0 ${record.width} ${record.height}`}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            cursor: readOnly ? "default" : "crosshair",
          }}
          onPointerDown={onPoint}
          onPointerMove={(e) => !readOnly && setHover(toImage(e))}
        >
          {line && (
            <g stroke="#e8590c" strokeWidth={sw} fill="#e8590c">
              <line
                x1={line.a[0]}
                y1={line.a[1]}
                x2={line.b[0]}
                y2={line.b[1]}
              />
              <circle cx={line.a[0]} cy={line.a[1]} r={sw * 2} />
              <circle cx={line.b[0]} cy={line.b[1]} r={sw * 2} />
            </g>
          )}
        </svg>
      </Box>
    </Stack>
  );
}
