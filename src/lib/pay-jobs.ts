import type { Dated } from "./ahead.ts";
import { addDays, daysBetween, nextPayday } from "./dates.ts";

// What each pay is for: the motorcycle from the 15th, utang and food from the last day. All amounts are integer centavos.

export type PayJobs = {
  /** The pay day that covers utang, or null for the last pay before each due date. */
  utang: number | null;
  /** The pay day that food and everything else comes from. */
  food: number | null;
  /** By bill id. A bill that isn't here is covered by the last pay before it is due. */
  bills: Record<string, number>;
};

/** What to pay. `bill` is null for utang. */
export type Job = Dated & { bill: string | null; name: string };

export type Cover = {
  /** The payday, or null for the money that is there already. */
  date: string | null;
  /** The pay that lands, or what is in the wallets without the savings buffer. */
  money: number;
  /** What it has to pay, grouped: all utang together, and each bill. */
  lines: { key: string; name: string; dates: string[]; amount: number }[];
  /** After paying all of it. Below zero: short by this much. */
  left: number;
  /** When this is the food money: what is left a day, until the next pay for food. */
  food: { perDay: number; until: string } | null;
};

const isDay = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 31;

/** The saved setting, without anything that can't be used. */
export function readJobs(saved: unknown): PayJobs {
  const s = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const bills = s.bills && typeof s.bills === "object" ? Object.entries(s.bills) : [];
  return {
    utang: isDay(s.utang) ? s.utang : null,
    food: isDay(s.food) ? s.food : null,
    bills: Object.fromEntries(bills.filter((b): b is [string, number] => isDay(b[1]))),
  };
}

type Schedule = { schedule_days: number[]; next_date: string };

/** The next payday of each pay day of the month that wasn't received yet, first one first. */
function nextByDay(allowances: Schedule[]): Map<number, string> {
  const next = new Map<number, string>();
  for (const a of allowances)
    for (const day of a.schedule_days) {
      const date = nextPayday(addDays(a.next_date, -1), [day]);
      if (date < (next.get(day) ?? "9999")) next.set(day, date);
    }
  return new Map([...next].sort(([, a], [, b]) => a.localeCompare(b)));
}

/** The last day the paydays shown can cover, to know how far ahead to look for dues. */
export const coverUntil = (today: string) => addDays(today, 160);

/**
 * The money there is now and the next paydays, each with what it has to pay and what is left. Each pay covers its
 * jobs until the next pay of the same day of the month lands.
 */
export function payCover({
  allowances,
  pays,
  jobs,
  owed,
  balance,
  today,
  count = 4,
}: {
  allowances: Schedule[];
  /** Every payday not received yet, up to `coverUntil`. */
  pays: Dated[];
  jobs: PayJobs;
  owed: Job[];
  balance: number;
  today: string;
  count?: number;
}): Cover[] {
  const next = nextByDay(allowances);
  // With one pay a month, everything comes from it.
  const food = next.size === 1 ? [...next.keys()][0] : jobs.food != null && next.has(jobs.food) ? jobs.food : null;
  const dates = new Map<string, number>();
  for (const [day, first] of next) for (let d = first, n = 0; n < count; d = nextPayday(d, [day]), n++) dates.set(d, day);
  const shown = [...dates.keys()].sort().slice(0, count);

  /** The payday that covers something due on `due`, or null when that pay was received already. */
  const payFor = (day: number | null | undefined, due: string): string | null => {
    const days = day != null && next.has(day) ? [day] : [...next.keys()];
    return [...dates].filter(([d, n]) => days.includes(n) && d <= due).map(([d]) => d).sort().at(-1) ?? null;
  };
  const owes = new Map<string | null, Job[]>();
  for (const j of owed) {
    const pay = payFor(j.bill ? jobs.bills[j.bill] : jobs.utang, j.date);
    owes.set(pay, [...(owes.get(pay) ?? []), j]);
  }

  return [null, ...shown].map((date) => {
    const lines = new Map<string, Cover["lines"][number]>();
    for (const j of (owes.get(date) ?? []).sort((a, b) => a.date.localeCompare(b.date))) {
      const key = j.bill ?? "utang";
      const line = lines.get(key) ?? { key, name: j.bill ? j.name : "Utang", dates: [], amount: 0 };
      lines.set(key, { ...line, dates: [...line.dates, j.date], amount: line.amount + j.amount });
    }
    const money = date ? pays.filter((p) => p.date === date).reduce((s, p) => s + p.amount, 0) : balance;
    const left = money - [...lines.values()].reduce((s, l) => s + l.amount, 0);
    const from = date && date > today ? date : today;
    const until = food == null ? null : date ? nextPayday(date, [food]) : next.get(food)!;
    const isFood = until != null && until > from && (date === null || dates.get(date) === food);
    return { date, money, lines: [...lines.values()], left, food: isFood ? { perDay: Math.max(Math.floor(left / daysBetween(from, until)), 0), until } : null };
  });
}
