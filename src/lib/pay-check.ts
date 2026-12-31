import { addDays, nextPayday } from "./dates.ts";

// Mistakes in the allowance schedules that would make Bulsa count pay that isn't coming, or on the wrong day.

export type Schedule = {
  id: string;
  name: string;
  schedule_days: number[];
  next_date: string;
  wallet_id: string;
  amount_centavos: number;
  next_amount_centavos?: number | null;
  auto_amount: boolean;
};

export type PayProblem =
  /** The next date isn't one of the days it repeats on. */
  | {
      kind: "off";
      id: string;
      name: string;
      days: number[];
      next_date: string;
      /** The day of the month that date is on. The last day of a month counts as 31. */
      day: number;
      /** The closest date after it that does fit the days. */
      move: string;
      /** When it would come again after that date. */
      then: string;
    }
  /** Two schedules pay on the same day: often one pay that was entered twice. */
  | { kind: "same"; key: string; ids: string[]; names: string[]; day: number }
  /** Schedules that look like one pay that comes twice a month. Combining them also takes care of their other problems. */
  | {
      kind: "twice";
      key: string;
      ids: string[];
      /** Their next dates, in the order of `ids`. */
      dates: string[];
      names: string[];
      /** The name for the combined one. */
      name: string;
      days: number[];
      next_date: string;
      /** False when they count right as they are, so there is no hurry. */
      wrong: boolean;
    };

/** The date's day of the month, or 31 when it is the last one, so it stays at the end of every month. */
export function dayOf(date: string): number {
  return addDays(date, 1).endsWith("-01") ? 31 : Number(date.slice(8));
}

/** The closest payday on or after the date. */
export const fitting = (date: string, days: number[]) => nextPayday(addDays(date, -1), days);

export const isOff = (date: string, days: number[]) => fitting(date, days) !== date;

/** Two days in a month can be one pay that comes twice, when they aren't close together. */
export const isTwice = (days: number[]) => days.length === 2 && Math.abs(days[1] - days[0]) >= 7;

const sorted = (days: number[]) => [...new Set(days)].sort((a, b) => a - b);

/** Schedules with the same wallet and amount that together pay on two days of the month. */
function twiceAMonth(schedules: Schedule[]): PayProblem[] {
  const groups = new Map<string, Schedule[]>();
  for (const a of schedules) {
    const key = `${a.wallet_id}:${a.auto_amount || (a.next_amount_centavos ?? a.amount_centavos)}`;
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return [...groups.values()].flatMap((all) => {
    if (all.length < 2) return [];
    // With a next date that doesn't fit, that date says more than the day it was given.
    const daysOf = (a: Schedule) => (isOff(a.next_date, a.schedule_days) ? [dayOf(a.next_date)] : a.schedule_days);
    const days = sorted(all.flatMap(daysOf));
    if (!isTwice(days)) return [];
    const byDate = [...all].sort((a, b) => a.next_date.localeCompare(b.next_date));
    const next_date = byDate[0].next_date;
    // A payday already received ahead of the others would come back when they are combined.
    const first = (d: number) => all.filter((a) => daysOf(a).includes(d)).map((a) => fitting(a.next_date, [d])).sort()[0];
    const gap = days.some((d) => first(d) !== fitting(next_date, [d]));
    if (gap) return [];
    const names = byDate.map((a) => a.name);
    const wrong = all.some((a) => isOff(a.next_date, a.schedule_days)) || new Set(all.flatMap((a) => a.schedule_days)).size < all.flatMap((a) => a.schedule_days).length;
    // Two different names on two different days are most likely two pays.
    if (!wrong && new Set(names).size > 1) return [];
    const count = (n: string) => names.filter((m) => m === n).length;
    return [
      {
        kind: "twice" as const,
        key: `twice:${all.map((a) => a.id).sort().join()}`,
        ids: byDate.map((a) => a.id),
        dates: byDate.map((a) => a.next_date),
        names,
        name: names.reduce((best, n) => (count(n) > count(best) ? n : best)),
        days,
        next_date,
        wrong,
      },
    ];
  });
}

/** What to show, without what someone said is fine and what combining schedules already takes care of. */
export function openProblems(problems: PayProblem[], fine: string[]): PayProblem[] {
  const open = problems.filter((p) => p.kind === "off" || !fine.includes(p.key));
  const covered = open.flatMap((p) => (p.kind === "twice" ? p.ids : []));
  return open.filter((p) => p.kind === "twice" || !(p.kind === "off" ? [p.id] : p.ids).every((id) => covered.includes(id)));
}

export function payProblems(schedules: Schedule[]): PayProblem[] {
  const off = schedules.filter((a) => isOff(a.next_date, a.schedule_days));
  // One with the wrong day would only be blamed twice.
  const right = schedules.filter((a) => !off.includes(a));
  const days = sorted(right.flatMap((a) => a.schedule_days));
  return [
    ...twiceAMonth(schedules),
    ...off.map((a) => ({
      kind: "off" as const,
      id: a.id,
      name: a.name,
      days: a.schedule_days,
      next_date: a.next_date,
      day: dayOf(a.next_date),
      move: fitting(a.next_date, a.schedule_days),
      then: nextPayday(a.next_date, a.schedule_days),
    })),
    ...days.flatMap((day) => {
      const both = right.filter((a) => a.schedule_days.includes(day));
      return both.length > 1 ? [{ kind: "same" as const, key: `${day}:${both.map((a) => a.id).sort().join()}`, ids: both.map((a) => a.id), names: both.map((a) => a.name), day }] : [];
    }),
  ];
}
