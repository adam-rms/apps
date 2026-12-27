// Whether help is open, and whether this member wants hints over the drawing. The choice is kept
// as one of the member's own values, so it follows them to every plan and every computer.
import { useCallback, useEffect, useState } from "react";
import { adamrms } from "../bridge";

const KEY = "help";

export interface HelpState {
  opened: boolean;
  open: () => void;
  close: () => void;
  /** Whether hints are shown over the drawing. */
  hints: boolean;
  setHints: (shown: boolean) => void;
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

export function useHelp(): HelpState {
  const [opened, setOpened] = useState(false);
  const [hints, setHintsShown] = useState(true);
  const kept = adamrms().context.storage.member === "read-write";

  useEffect(() => {
    if (!kept) return;
    adamrms()
      .storage.member.get<{ hints?: boolean }>(KEY)
      .then(
        ({ value }) => {
          if (value?.hints === false) setHintsShown(false);
        },
        () => undefined,
      );
  }, [kept]);

  const setHints = useCallback(
    (shown: boolean) => {
      setHintsShown(shown);
      // If it can't be kept, the hints are only back the next time the editor opens.
      if (kept)
        adamrms()
          .storage.member.put(KEY, { hints: shown })
          .catch(() => undefined);
    },
    [kept],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || typing(e.target)) return;
      e.preventDefault();
      setOpened((now) => !now);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return {
    opened,
    open: useCallback(() => setOpened(true), []),
    close: useCallback(() => setOpened(false), []),
    hints,
    setHints,
  };
}
