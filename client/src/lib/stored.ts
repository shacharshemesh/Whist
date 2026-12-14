import { useSyncExternalStore } from 'react';

/** A string shared by all components that is remembered until the browser tab closes. */
export function createStored(key: string) {
  const listeners = new Set<() => void>();
  // Used when storage is blocked, so the game still works for this visit.
  let memory = '';
  const get = () => {
    try {
      return sessionStorage.getItem(key) ?? memory;
    } catch {
      return memory;
    }
  };
  const set = (value: string) => {
    memory = value;
    try {
      sessionStorage.setItem(key, value);
    } catch {
      // Storage is blocked; the copy in memory is enough.
    }
    listeners.forEach((listener) => listener());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return { get, set, use: () => useSyncExternalStore(subscribe, get) };
}
