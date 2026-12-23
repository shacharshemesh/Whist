import { useSyncExternalStore } from 'react';

interface Options {
  /** Also keep the value after the browser closes, as the starting value for new tabs. */
  remember?: boolean;
  /** One value for every tab of the browser, kept after it closes. Other tabs see changes at once. */
  shared?: boolean;
  /** With `shared`: called when another tab changes the value. */
  onOtherTab?: () => void;
}

/**
 * A string shared by all components. By default each browser tab has its own copy, kept until the tab closes.
 * With `remember`, a new tab starts from the value last set in any tab.
 */
export function createStored(key: string, { remember = false, shared = false, onOtherTab }: Options = {}) {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  // Used when storage is blocked, so the game still works for this visit.
  let memory = '';
  const get = () => {
    try {
      if (shared) return localStorage.getItem(key) ?? memory;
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
      if (!shared) sessionStorage.setItem(key, value);
      if (remember || shared) localStorage.setItem(key, value);
    } catch {
      // Storage is blocked; the copy in memory is enough.
    }
    notify();
  };
  if (shared) {
    window.addEventListener('storage', (event) => {
      if (event.key !== key) return;
      notify();
      onOtherTab?.();
    });
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return { get, set, use: () => useSyncExternalStore(subscribe, get) };
}
