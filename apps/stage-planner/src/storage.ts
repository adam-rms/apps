/**
 * Scales a floor plan image down to at most 2000px on its longest side, and keeps whichever of
 * PNG or JPEG is smaller.
 */
export async function compressFloorPlan(
  file: Blob,
): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * s),
    height = Math.round(bmp.height * s);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bmp, 0, 0, width, height);
  const toBlob = (type: string, quality?: number) =>
    new Promise<Blob>((resolve, reject) =>
      c.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Couldn't read that image"))),
        type,
        quality,
      ),
    );
  const [png, jpg] = await Promise.all([
    toBlob("image/png"),
    toBlob("image/jpeg", 0.85),
  ]);
  return { blob: png.size < jpg.size ? png : jpg, width, height };
}
