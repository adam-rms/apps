import { useEffect, useState } from "react";
import { Center, Image } from "@mantine/core";
import { IconPackage } from "@tabler/icons-react";
import { useStore } from "../store";
import { adamrms } from "../bridge";

const images = new Map<string, Promise<string | null>>();

/** A thumbnail as an object URL, fetched once through AdamRMS. */
function thumbnail(uuid: string) {
  let image = images.get(uuid);
  if (!image) {
    image = adamrms()
      .thumbnails.get(uuid)
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => null);
    images.set(uuid, image);
  }
  return image;
}

/** An asset type's thumbnail, or an icon when it has none. */
export function Thumbnail({
  uuid,
  size = 48,
}: {
  uuid: string | null;
  size?: number;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setSrc(null);
    if (uuid) void thumbnail(uuid).then((url) => live && setSrc(url));
    return () => {
      live = false;
    };
  }, [uuid]);
  if (!src)
    return (
      <Center
        w={size}
        h={size}
        bg="gray.1"
        style={{ borderRadius: 4, flex: "none" }}
      >
        <IconPackage size={size * 0.5} color="#adb5bd" />
      </Center>
    );
  return (
    <Image
      src={src}
      w={size}
      h={size}
      fit="contain"
      radius="sm"
      bg="white"
      style={{ flex: "none" }}
      alt=""
      draggable={false}
    />
  );
}

/** The thumbnail of the asset type chosen for this part, or an icon. */
export function ItemThumb({ no, size = 48 }: { no: string; size?: number }) {
  const thumbnailUUID = useStore((s) => {
    const type = s.parts.map[no];
    return type
      ? (s.assetTypes.find((t) => t.uuid === type)?.thumbnailUUID ?? null)
      : null;
  });
  return <Thumbnail uuid={thumbnailUUID} size={size} />;
}
