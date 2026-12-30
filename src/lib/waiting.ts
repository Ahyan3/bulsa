import { parsePeso } from "./money.ts";

// Spending and income typed without internet. They wait on this device and are sent once there is a connection.
// `id` is the request id, so sending one twice never saves it twice.

export type Waiting = {
  id: string;
  /** Who typed it. Only ever shown and sent while that person is signed in. */
  account: string;
  type: "expense" | "income";
  wallet_id: string;
  /** For showing it. The balance on the phone doesn't change until it is saved. */
  wallet: string;
  amount: number;
  category: string;
  note: string;
  on: string;
  /** Why Bulsa wouldn't save it. */
  error?: string;
};

export const WAITING = "bulsa-waiting";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);

/** True for something that can be saved. The server checks again with the same rules. */
export function isWaiting(v: unknown): v is Waiting {
  if (typeof v !== "object" || v === null) return false;
  const w = v as Record<string, unknown>;
  return (
    isId(w.id) && isId(w.account) && isId(w.wallet_id) &&
    (w.type === "expense" || w.type === "income") &&
    Number.isSafeInteger(w.amount) && (w.amount as number) > 0 &&
    typeof w.category === "string" && typeof w.note === "string" &&
    typeof w.on === "string" && DATE.test(w.on)
  );
}

export function readWaiting(saved: string | null): Waiting[] {
  if (!saved) return [];
  try {
    const list: unknown = JSON.parse(saved);
    return Array.isArray(list) ? list.filter(isWaiting) : [];
  } catch {
    return [];
  }
}

/** From the Log spending form. `today`: the phone's own date, for a form without one. */
export function toWaiting(fd: FormData, account: string | null, wallets: { id: string; name: string }[], today: string): Waiting | { error: string } {
  const get = (k: string) => String(fd.get(k) ?? "").trim();
  if (!account) return { error: "Open Bulsa once with internet first, then this works offline too." };
  const wallet = wallets.find((w) => w.id === get("wallet_id"));
  if (!wallet) return { error: "Paying later needs internet. Pick a wallet, or try again when you're back online." };
  const amount = parsePeso(get("amount"));
  if (amount == null) return { error: "Amount: enter an amount like 1,234.50" };
  if (amount <= 0) return { error: "Amount must be more than ₱0" };
  const w = {
    id: get("request_id"),
    account,
    type: get("type") === "income" ? ("income" as const) : ("expense" as const),
    wallet_id: wallet.id,
    wallet: wallet.name,
    amount,
    category: get("category"),
    note: get("note"),
    on: get("occurred_on") || today,
  };
  return isWaiting(w) ? w : { error: "This phone couldn't keep it. Try again when you're back online." };
}

/** Adds one, or replaces the one with the same id. */
export const withEntry = (list: Waiting[], w: Waiting) => [...list.filter((x) => x.id !== w.id), w];
export const without = (list: Waiting[], id: string) => list.filter((x) => x.id !== id);
