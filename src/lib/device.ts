"use client";

import { useSyncExternalStore } from "react";

// Small things kept on this device only, in localStorage. Null when nothing is kept, or when the phone doesn't allow it.

const listeners = new Set<() => void>();

export function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** False when the phone couldn't keep it. */
export function store(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    return false;
  }
  listeners.forEach((l) => l());
  return true;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb); // Another tab.
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export const useStored = (key: string) => useSyncExternalStore(subscribe, () => stored(key), () => null);
