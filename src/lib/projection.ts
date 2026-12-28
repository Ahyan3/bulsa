import { scheduledPay, type PaySchedule } from "./ahead.ts";
import { nextBillDate } from "./bills.ts";
import { salaryIn, type PayChange } from "./budget.ts";

// What would be left at the end of a month if every paycheck comes and every due is paid. All amounts are integer
// centavos. Everyday spending isn't in it.

/** `pay` and `due` are that month's own. `left` carries on from the month before, with the savings buffer taken off. */
export type MonthProjection = { month: string; pay: number; due: number; left: number };

/**
 * Every month from this one to the last with a due. Late dues and paychecks count in this month.
 * This month's pay is the allowances not received yet, because the rest is already in the wallets. Later months get
 * the whole salary, or the allowances when no salary is set. An auto allowance is the salary minus the dues, so here
 * it counts as its full share of the salary: the dues are taken off on their own.
 */
export function projectMonths({
  balance,
  buffer,
  salary,
  change = null,
  allowances,
  dueMonths,
  today,
}: {
  balance: number;
  buffer: number;
  salary: number;
  change?: PayChange | null;
  allowances: PaySchedule[];
  dueMonths: { month: string; total: number }[];
  today: string;
}): MonthProjection[] {
  const start = today.slice(0, 7);
  const last = dueMonths.reduce((a, m) => (m.month > a ? m.month : a), start);
  const add = (map: Map<string, number>, month: string, amount: number) => {
    const m = month < start ? start : month;
    map.set(m, (map.get(m) ?? 0) + amount);
  };

  const due = new Map<string, number>();
  for (const m of dueMonths) add(due, m.month, m.total);
  const scheduled = new Map<string, number>();
  for (const p of scheduledPay({ salary, change, allowances }, `${last}-31`)) add(scheduled, p.date.slice(0, 7), p.amount);

  const months: MonthProjection[] = [];
  let left = balance - buffer;
  for (let n = 0, month = start; month <= last; month = nextBillDate(`${start}-01`, 1, ++n).slice(0, 7)) {
    const pay = n > 0 && salary > 0 ? salaryIn(month, salary, change) : (scheduled.get(month) ?? 0);
    const owed = due.get(month) ?? 0;
    left += pay - owed;
    months.push({ month, pay, due: owed, left });
  }
  return months;
}
