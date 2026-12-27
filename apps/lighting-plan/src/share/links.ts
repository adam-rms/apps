// A plan's public links, kept in AdamRMS through the page bridge. Each link shows one file: the
// copy of the plan issued for it (issue.ts), saved on the record beside the plan. A note in the
// App's own values says which plan each link's copy is of, so the plan can be issued again.
import type { PublicLink } from "@adam-rms/app-bridge";
import { adamrms, AdamRMSError } from "../bridge";
import type { PlanDocument } from "../model";
import {
  issuedCopy,
  planPictures,
  writeIssue,
  type IssueOptions,
} from "./issue";

const NOTE_PREFIX = "public-link:";
/** The largest copy AdamRMS will show through a link. */
export const MAX_ISSUE_BYTES = 20 * 1024 * 1024;

interface LinkNote {
  planId: string;
  /** The copy the link shows. Missing on a note made before it was kept. */
  fileUuid?: string;
  paperwork: boolean;
  issuedAt: string;
}

export interface PlanLink extends PublicLink, LinkNote {}

/** Whether this AdamRMS has public links, and this member may create them here. */
export const canShare = () =>
  adamrms().context.publicLinks?.canCreate === true &&
  adamrms().context.canWriteFiles &&
  adamrms().context.storage.app === "read-write";

const dataAddress = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** The bytes of the copy of a plan to share, with its pictures inside it. */
async function issue(plan: PlanDocument, options: IssueOptions) {
  const names = new Map<string, string>();
  const pictures: Record<string, string> = {};
  // Only the pictures the copy draws: none from a layer that isn't shared.
  const drawn = planPictures(issuedCopy(plan, options));
  for (const [index, file] of drawn.entries()) {
    try {
      const { file: meta, data } = await adamrms().files.get(
        file.fileUuid,
        file.on === "venue" ? { on: "venue" } : {},
      );
      const name = `picture-${index + 1}`;
      names.set(file.fileUuid, name);
      pictures[name] = await dataAddress(
        new Blob([data], { type: meta.mimeType ?? "image/png" }),
      );
    } catch {
      // A picture that's gone leaves its outline on the plan, as it does in the editor.
      names.set(file.fileUuid, `picture-${index + 1}`);
    }
  }
  const issuedAt = new Date().toISOString();
  const data = new TextEncoder().encode(
    JSON.stringify(
      writeIssue({
        plan: issuedCopy(plan, options, names),
        paperwork: options.paperwork,
        issuedAt,
        pictures,
      }),
    ),
  ).buffer as ArrayBuffer;
  if (data.byteLength > MAX_ISSUE_BYTES)
    throw new Error(
      "The plan's pictures make it too large to share. Use smaller pictures, then try again.",
    );
  return { data, issuedAt };
}

const fileName = (plan: PlanDocument) => `${plan.name} (public link copy).plan`;

/** This plan's links that haven't been revoked, newest first. */
export async function planLinks(planId: string): Promise<PlanLink[]> {
  const [{ links }, { keys }] = await Promise.all([
    adamrms().publicLinks.list(),
    adamrms().storage.app.list({ prefix: NOTE_PREFIX }),
  ]);
  const noted = new Set(keys.map(({ key }) => key));
  const found = await Promise.all(
    links
      .filter((link) => noted.has(NOTE_PREFIX + link.uuid))
      .map(async (link) => {
        const { value } = await adamrms().storage.app.get<LinkNote>(
          NOTE_PREFIX + link.uuid,
        );
        return value?.planId === planId ? { ...link, ...value } : null;
      }),
  );
  return found.filter((link): link is PlanLink => link !== null);
}

/**
 * Issues a copy of the plan and asks AdamRMS for a link to it. AdamRMS asks the member, and shows
 * them the link's address itself. Gives null if the member chose not to make the link.
 */
export async function createLink(
  plan: PlanDocument,
  options: IssueOptions & { name: string; expiresAt: string | null },
): Promise<PlanLink | null> {
  const { data, issuedAt } = await issue(plan, options);
  const { file } = await adamrms().files.put({
    name: fileName(plan),
    contentType: "application/octet-stream",
    data,
  });
  let link: PublicLink | null;
  try {
    link = await adamrms().publicLinks.create({
      fileUuid: file.uuid,
      name: options.name,
      expiresAt: options.expiresAt,
    });
  } catch (error) {
    await adamrms()
      .files.delete(file.uuid)
      .catch(() => undefined);
    throw error;
  }
  if (!link) {
    await adamrms()
      .files.delete(file.uuid)
      .catch(() => undefined);
    return null;
  }
  const note: LinkNote = {
    planId: plan.id,
    fileUuid: file.uuid,
    paperwork: options.paperwork,
    issuedAt,
  };
  await adamrms().storage.app.put(NOTE_PREFIX + link.uuid, note);
  return { ...link, ...note };
}

/** Issues the plan again for a link, so the same address shows the plan as it is now. */
export async function reissueLink(
  plan: PlanDocument,
  link: PlanLink,
): Promise<PlanLink> {
  const { data, issuedAt } = await issue(plan, { paperwork: link.paperwork });
  await adamrms().files.put({
    name: fileName(plan),
    contentType: "application/octet-stream",
    data,
    fileUuid: link.fileUUID,
  });
  const note: LinkNote = {
    planId: plan.id,
    fileUuid: link.fileUUID,
    paperwork: link.paperwork,
    issuedAt,
  };
  await adamrms().storage.app.put(NOTE_PREFIX + link.uuid, note);
  return { ...link, ...note };
}

/** Stops a link working at once, and deletes the copy it showed. */
export async function revokeLink(link: PlanLink): Promise<void> {
  await adamrms().publicLinks.revoke(link.uuid);
  await adamrms()
    .files.delete(link.fileUUID)
    .catch(() => undefined);
  await adamrms()
    .storage.app.delete(NOTE_PREFIX + link.uuid)
    .catch(() => undefined);
}

/**
 * Stops every public link to a plan, whoever made them, before the plan is deleted. It deletes
 * the copy each link shows, which AdamRMS answers by revoking the link, so it works for links
 * this member isn't allowed to see, and tells them nothing about those links.
 */
export async function stopPlanLinks(planId: string): Promise<void> {
  if (adamrms().context.storage.app === "none") return;
  const { keys } = await adamrms().storage.app.list({ prefix: NOTE_PREFIX });
  for (const { key } of keys) {
    const { value } = await adamrms().storage.app.get<LinkNote>(key);
    // A note that doesn't say which copy its link shows is left for the links below.
    if (value?.planId !== planId || !value.fileUuid) continue;
    await adamrms()
      .files.delete(value.fileUuid)
      .catch((error) => {
        // Already gone, so its link has stopped.
        if (!(error instanceof AdamRMSError && error.code === "NOT_FOUND"))
          throw error;
      });
    await adamrms()
      .storage.app.delete(key)
      .catch(() => undefined);
  }
  // Links made before a note said which copy they show: the ones this member can see.
  if (adamrms().context.publicLinks)
    for (const link of await planLinks(planId)) await revokeLink(link);
}
