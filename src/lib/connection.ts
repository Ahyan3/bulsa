"use client";

import { useSyncExternalStore } from "react";
import { manilaToday } from "@/lib/dates";
import { store } from "@/lib/device";

// One place that knows if the phone is online and how old the numbers on screen are.
type State = {
  offline: boolean;
  /** This page is the copy kept on the device (public/sw.js), not a live one. */
  saved: boolean;
  loadedAt: number | null;
};

const SERVER: State = { offline: false, saved: false, loadedAt: null };
let state: State = SERVER;
if (typeof document !== "undefined") {
  const saved = document.documentElement.dataset.offline === "saved";
  state = { offline: saved || !navigator.onLine, saved, loadedAt: null };
}

const listeners = new Set<() => void>();
function set(next: Partial<State>) {
  state = { ...state, ...next };
  if (!state.saved) {
    if (state.offline) document.documentElement.dataset.offline = "live";
    else delete document.documentElement.dataset.offline;
  }
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const connection = () => state;
export const useConnection = () => useSyncExternalStore(subscribe, connection, () => SERVER);
export const setOffline = (offline: boolean) => offline !== state.offline && set({ offline });

export function setLoadedAt(at: number) {
  set({ loadedAt: at });
  saveForOffline(false);
}

/** Asks for one tiny file, because a phone can say it is online when nothing gets through. */
export async function canReach(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    const res = await fetch(`/icon.svg?ping=${Date.now()}`, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(6000) });
    return res.ok;
  } catch {
    return false;
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
let forced = false;
/** Updates the copies on this device. `force`: something changed, so even recent copies are out of date. */
export function saveForOffline(force: boolean) {
  forced ||= force;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (state.offline || !("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const worker = reg?.active;
    if (!worker) return; // Not installed yet. Connection asks again once it is.
    worker.postMessage({ type: "save", force: forced });
    forced = false;
  }, 2000);
}

/** Removes every saved screen from this device. Entries still waiting to be saved stay: they are the only copy, and only their owner sees them. */
export async function clearSaved() {
  clearTimeout(timer);
  store("bulsa-daily", null);
  if (!("caches" in window)) return;
  const reg = await navigator.serviceWorker?.getRegistration();
  reg?.active?.postMessage({ type: "clear" });
  for (const name of await caches.keys()) if (name.startsWith("bulsa-pages")) await caches.delete(name);
}

const never = () => () => {};
/** Today by this device's clock. A saved page can be days old, so "tomorrow" must not come from the page. */
export const useToday = (serverToday: string) => useSyncExternalStore(never, manilaToday, () => serverToday);
