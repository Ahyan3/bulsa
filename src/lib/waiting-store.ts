"use client";

import type { ActionState } from "@/app/(app)/actions";
import { manilaToday } from "@/lib/dates";
import { store, stored, useStored } from "@/lib/device";
import { formatPeso } from "@/lib/money";
import type { Wallet } from "@/lib/types";
import { readWaiting, toWaiting, WAITING, withEntry, without, type Waiting } from "@/lib/waiting";

// Who is signed in, set by WaitingEntries. A saved copy of a screen has it too, so it is known offline.
let account: string | null = null;
export const setAccount = (id: string) => {
  account = id;
};

const save = (list: Waiting[]) => store(WAITING, list.length ? JSON.stringify(list) : null);

/** Keeps what was typed in the Log spending or Log income form on this device. */
export function keepWaiting(fd: FormData, wallets: Wallet[]): ActionState {
  const w = toWaiting(fd, account, wallets, manilaToday());
  if ("error" in w) return w;
  if (!save(withEntry(readWaiting(stored(WAITING)), w))) return { error: "This phone has no room to keep it. Try again when you're back online." };
  return { ok: Date.now(), toast: { text: `${formatPeso(w.amount)} kept on this phone`, detail: "Bulsa saves it when you're back online." } };
}

export const dropWaiting = (id: string) => save(without(readWaiting(stored(WAITING)), id));
export function markWaiting(id: string, error: string) {
  const list = readWaiting(stored(WAITING));
  save(list.map((w) => (w.id === id ? { ...w, error } : w)));
}
export const waitingFor = (id: string) => readWaiting(stored(WAITING)).filter((w) => w.account === id);
export const useWaiting = (id: string) => readWaiting(useStored(WAITING)).filter((w) => w.account === id);
