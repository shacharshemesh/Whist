import { useSyncExternalStore } from 'react';

interface Options {
  /** Also keep the value after the browser closes, as the starting value for new tabs. */
  remember?: boolean;
}

/**
 * A string shared by all components. Each browser tab has its own copy, kept until the tab closes.
 * With `remember`, a new tab starts from the value last set in any tab.
 */
export function createStored(key: string, { remember = false }: Options = {}) {
  const listeners = new Set<() => void>();
  // Used when storage is blocked, so the game still works for this visit.
  let memory = '';
  const get = () => {
    try {
      let value = sessionStorage.getItem(key);
      if (value === null && remember) {
        // Copied into this tab, so a change in another tab doesn't affect it later.
        value = localStorage.getItem(key);
        if (value !== null) sessionStorage.setItem(key, value);
      }
      return value ?? memory;
    } catch {
      return memory;
    }
  };
  const set = (value: string) => {
    memory = value;
    try {
      sessionStorage.setItem(key, value);
      if (remember) localStorage.setItem(key, value);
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
