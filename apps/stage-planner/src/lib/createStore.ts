import { useSyncExternalStore } from "react";

/**
 * A small store, used as zustand's `create` was: `useStore(selector)` in components, and
 * `useStore.getState()` / `useStore.setState(patch)` anywhere. Selectors must return values
 * already in the state, not new objects, or React renders again forever.
 */
export function create<T extends object>(init: () => T) {
  let state = init();
  const listeners = new Set<() => void>();
  const getState = () => state;
  const setState = (patch: Partial<T>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  function useStore<U>(selector: (state: T) => U): U {
    return useSyncExternalStore(subscribe, () => selector(state));
  }
  return Object.assign(useStore, { getState, setState, subscribe });
}
