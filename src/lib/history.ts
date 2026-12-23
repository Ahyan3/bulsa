import type { Transaction } from "./types.ts";
import { addDays } from "./dates.ts";

// Balances over time, worked out backwards from today's balance and the logged activity. All integer centavos.
// A balance typed in by hand isn't activity, so it counts as if it had always been there.

export type Flow = Pick<Transaction, "wallet_id" | "to_wallet_id" | "type" | "amount_centavos" | "occurred_on">;
export type BalancePoint = { date: string; centavos: number };

/** What one entry did to these wallets together. Moving money between two of them is 0. */
export function flowDelta(t: Flow, wallets: Set<string>): number {
  let d = 0;
  if (t.wallet_id && wallets.has(t.wallet_id)) d += t.type === "income" ? t.amount_centavos : -t.amount_centavos;
  if (t.type === "transfer" && t.to_wallet_id && wallets.has(t.to_wallet_id)) d += t.amount_centavos;
  return d;
}

/** Balance at the end of each day, from `start` to `today`. */
export function balanceHistory(balance: number, flows: Flow[], wallets: Set<string>, start: string, today: string): BalancePoint[] {
  const perDay = new Map<string, number>();
  for (const t of flows) {
    const day = t.occurred_on > today ? today : t.occurred_on;
    perDay.set(day, (perDay.get(day) ?? 0) + flowDelta(t, wallets));
  }
  const points: BalancePoint[] = [];
  let centavos = balance;
  for (let date = today; date >= start; date = addDays(date, -1)) {
    points.push({ date, centavos });
    centavos -= perDay.get(date) ?? 0;
  }
  return points.reverse();
}

/** Money that came into and left these wallets since `from`. */
export function moneyMoved(flows: Flow[], wallets: Set<string>, from: string): { in: number; out: number } {
  const sum = { in: 0, out: 0 };
  for (const t of flows) {
    if (t.occurred_on < from) continue;
    const d = flowDelta(t, wallets);
    if (d > 0) sum.in += d;
    else sum.out -= d;
  }
  return sum;
}

/** Periods worth offering: a longer one only once there is history to fill it. */
export function periodsFor(days: number): number[] {
  return [7, 30, 90].filter((_, i, all) => i === 0 || days > all[i - 1]);
}
