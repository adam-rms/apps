// A record's files as AdamRMS gives them to a function's handler, kept in memory, for tests.
import type { PlanFileInfo, PlanFiles } from "../src/ai/functions";

export class Conflict extends Error {
  code = "CONFLICT";
}

export function fakeFiles() {
  const stored = new Map<
    string,
    { record: string; uuid: string; file: PlanFileInfo; text: string }
  >();
  let next = 1;
  const files: PlanFiles = {
    async list({ record, uuid }) {
      return {
        files: [...stored.values()]
          .filter((entry) => entry.record === record && entry.uuid === uuid)
          .map((entry) => entry.file),
      };
    },
    async get({ record, uuid, fileUuid }) {
      const entry = stored.get(fileUuid);
      if (!entry || entry.record !== record || entry.uuid !== uuid)
        throw new Error("File not found, or it has been deleted.");
      return { file: entry.file, text: entry.text };
    },
    async put({ record, uuid, name, text, fileUuid, ifVersion }) {
      const old = fileUuid ? stored.get(fileUuid) : undefined;
      if (fileUuid && !old)
        throw new Error("File not found, or it has been deleted.");
      if (old && ifVersion !== undefined && old.file.version !== ifVersion)
        throw new Conflict("The file has changed.");
      const file: PlanFileInfo = {
        uuid: old?.file.uuid ?? `file-${next++}`,
        // AdamRMS keeps a file's name when it's saved again.
        name: old?.file.name ?? name.replace(/\.json$/, ""),
        extension: "json",
        mimeType: "application/json",
        sizeBytes: text.length,
        version: (old?.file.version ?? 0) + 1,
        updatedAt: "2026-01-01T00:00:00.000Z",
        appInstallationUUID: "installation",
      };
      stored.set(file.uuid, { record, uuid, file, text });
      return { file };
    },
  };
  return { files, stored };
}
