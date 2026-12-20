import { useEffect } from "react";
import {
  useDebouncedCallback,
  useDocumentVisibility,
  useWindowEvent,
} from "@mantine/hooks";
import { useStore, flushSave } from "../store";
import { adamrms } from "../bridge";

// Each save writes a new version of the plan's file, so wait for a pause in the editing.
const IDLE_MS = 3000;

/**
 * Saves changed plans to the project once the member pauses, or straight away when the page is
 * hidden. While anything is unsaved, AdamRMS asks before the browser tab closes.
 */
export function Autosave() {
  const project = useStore((s) => s.project);
  const unsaved = useStore((s) => s.unsaved.length > 0);
  const save = useDebouncedCallback(
    () => {
      void flushSave();
    },
    { delay: IDLE_MS, flushOnUnmount: true },
  );
  useEffect(() => {
    if (unsaved) save();
  }, [project, unsaved]);
  useEffect(() => {
    void adamrms().ui.unsaved(unsaved);
  }, [unsaved]);
  const flushNow = () => {
    save.cancel();
    void flushSave();
  };
  useWindowEvent("pagehide", flushNow);
  const visibility = useDocumentVisibility();
  useEffect(() => {
    if (visibility === "hidden") flushNow();
  }, [visibility]);
  return null;
}
