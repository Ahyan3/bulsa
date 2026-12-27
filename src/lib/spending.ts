import { EXPENSE_CATEGORIES } from "./types.ts";

// Where the money goes: spending per category and month, against the limits set for a month. All amounts are integer centavos.

export type Limits = Record<string, number>;
export type SpendRow = { id: string; type: string; category: string | null; amount_centavos: number; occurred_on: string; note: string | null };
export type CategorySpend = { name: string; emoji: string; total: number; /** Whole percent of the month's spending. */ share: number; limit: number | null; rows: SpendRow[] };
export type SpendMonth = { month: string; total: number; categories: CategorySpend[]; bills: number; utang: number };

const OTHER = "Other";
const EMOJI = new Map(EXPENSE_CATEGORIES.map((c) => [c.name, c.emoji]));

/** Limits as saved in settings. Anything that isn't a whole amount above zero is left out. */
export function readLimits(saved: unknown): Limits {
  if (typeof saved !== "object" || saved === null || Array.isArray(saved)) return {};
  return Object.fromEntries(Object.entries(saved).filter((e): e is [string, number] => Number.isSafeInteger(e[1]) && (e[1] as number) > 0));
}

/**
 * One entry per month that has something, oldest first, and always `current`. Categories go from most to least
 * spent; ones with a limit are listed even at zero. Paying utang and bills is kept apart: a pay-later purchase is
 * already spending on the day it was bought.
 */
export function spendByMonth(rows: SpendRow[], limits: Limits, current: string): SpendMonth[] {
  const months = new Map<string, SpendRow[]>([[current, []]]);
  for (const r of rows) {
    const m = r.occurred_on.slice(0, 7);
    months.set(m, [...(months.get(m) ?? []), r]);
  }
  const sum = (list: SpendRow[]) => list.reduce((s, r) => s + r.amount_centavos, 0);
  return [...months]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, all]) => {
      const spent = all.filter((r) => r.type === "expense");
      const paid = all.filter((r) => r.type === "payment");
      const groups = new Map<string, SpendRow[]>(Object.keys(limits).map((name) => [name, []]));
      for (const r of spent) {
        const name = r.category || OTHER;
        groups.set(name, [...(groups.get(name) ?? []), r]);
      }
      const total = sum(spent);
      return {
        month,
        total,
        categories: [...groups]
          .map(([name, list]) => ({
            name,
            emoji: EMOJI.get(name) ?? "✨",
            total: sum(list),
            share: total > 0 ? Math.round((sum(list) / total) * 100) : 0,
            limit: limits[name] ?? null,
            rows: list.sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)),
          }))
          .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
        bills: sum(paid.filter((r) => r.category === "bill")),
        utang: sum(paid.filter((r) => r.category !== "bill")),
      };
    });
}

export type LimitState = "ok" | "near" | "over";
/** Near: 80% or more is used. */
export const limitState = (spent: number, limit: number): LimitState => (spent > limit ? "over" : spent * 5 >= limit * 4 ? "near" : "ok");
