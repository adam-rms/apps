// Saving a file from the page. A page may start a download, though it has no network.
export function download(name: string, type: string, data: BlobPart) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  // Characters a file name can't have, on any system.
  link.download = name.replace(/[\\/:*?"<>|]+/g, " ").trim();
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
