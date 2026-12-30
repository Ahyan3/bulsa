import { addDays, nextPayday } from "./dates.ts";

// Mistakes in the allowance schedules that would make Bulsa count pay that isn't coming, or on the wrong day.

export type Schedule = { id: string; name: string; schedule_days: number[]; next_date: string };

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
  | { kind: "same"; key: string; names: string[]; day: number };

/** The date's day of the month, or 31 when it is the last one, so it stays at the end of every month. */
export function dayOf(date: string): number {
  return addDays(date, 1).endsWith("-01") ? 31 : Number(date.slice(8));
}

/** The closest payday on or after the date. */
export const fitting = (date: string, days: number[]) => nextPayday(addDays(date, -1), days);

export const isOff = (date: string, days: number[]) => fitting(date, days) !== date;

export function payProblems(schedules: Schedule[]): PayProblem[] {
  const off = schedules.filter((a) => isOff(a.next_date, a.schedule_days));
  // One with the wrong day would only be blamed twice.
  const right = schedules.filter((a) => !off.includes(a));
  const days = [...new Set(right.flatMap((a) => a.schedule_days))].sort((a, b) => a - b);
  return [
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
      return both.length > 1 ? [{ kind: "same" as const, key: `${day}:${both.map((a) => a.id).sort().join()}`, names: both.map((a) => a.name), day }] : [];
    }),
  ];
}
