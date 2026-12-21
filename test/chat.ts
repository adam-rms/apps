// Fixtures for the chat Apps' tests (apps/slack, apps/discord). They run each App's handlers
// here, with AdamRMS's `ctx`, `adamrms.*` and the network replaced.
import { afterEach, vi } from "vitest";

export const ORGANISATION = {
  uuid: "org-1",
  name: "Riverside Hire",
  url: "https://adam-rms.com/org/riverside",
};

export function chatContext(
  settings: Record<string, unknown>,
  stored: Map<string, unknown> = new Map(),
) {
  return {
    settings,
    organisation: ORGANISATION,
    storage: {
      get: async (key: string) => stored.get(key),
      put: async (key: string, value: unknown) => void stored.set(key, value),
    },
  };
}

/** Notifications as notifications.list returns them. */
export const NOTIFICATIONS = [
  {
    uuid: "n-1",
    title: "Jane Smith moved Summer festival to Confirmed.",
    path: "/projects/12",
    type: "PROJECTS",
    event: "project.status-changed",
    actorUUID: "u-1",
    record: { type: "project", uuid: "p-1" },
    read: false,
    createdAt: "2026-12-20T10:00:00.000Z",
  },
  {
    uuid: "n-2",
    title: "Sam Patel marked Lamp out on MAC Aura #3 as Repaired.",
    path: "/maintenance/7",
    type: "MAINTENANCE-STATUS",
    event: "maintenance-job.status-changed",
    actorUUID: "u-2",
    record: { type: "maintenance-job", uuid: "m-7" },
    read: false,
    createdAt: "2026-12-20T10:01:00.000Z",
  },
];

/**
 * Stands in for AdamRMS's functions and the channel. Records each call and what was posted, and
 * answers the channel with `status`.
 */
export function chatNetwork(
  options: {
    status?: number;
    notifications?: unknown[];
    watching?: boolean;
  } = {},
) {
  const calls: { name: string; input: unknown }[] = [];
  const posted: { url: string; body: unknown }[] = [];
  const record = (name: string, answer: unknown) => async (input: unknown) => {
    calls.push({ name, input });
    return answer;
  };
  vi.stubGlobal("adamrms", {
    notifications_list: record("notifications_list", {
      notifications: options.notifications ?? NOTIFICATIONS,
    }),
    notifications_mark_read: record("notifications_mark_read", {}),
    watches_add: record("watches_add", { watching: true }),
    watches_remove: record("watches_remove", { watching: false }),
    watches_add_new: record("watches_add_new", { watching: true }),
    watches_remove_new: record("watches_remove_new", { watching: false }),
    watches_watchers: record("watches_watchers", {
      watching: options.watching ?? false,
    }),
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    posted.push({ url, body: JSON.parse(String(init.body)) });
    const status = options.status ?? 204;
    return new Response(status === 204 ? null : "no_service", { status });
  });
  return { calls, posted };
}

afterEach(() => {
  vi.unstubAllGlobals();
});
