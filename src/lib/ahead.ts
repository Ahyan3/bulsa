import { salaryIn, type PayChange } from "./budget.ts";
import { addDays, daysBetween, nextPayday } from "./dates.ts";

// What can be spent a day so the wallets also last through the tight days after the next payday. All amounts are
// integer centavos.

export type PaySchedule = {
  amount_centavos: number;
  schedule_days: number[];
  next_date: string;
  auto_amount: boolean;
  next_amount_centavos?: number | null;
  next_amount_from?: string | null;
};
export type Dated = { date: string; amount: number };

/** What a payday pays, with a planned pay change counted from the day it starts. */
export const amountOn = (a: Pick<PaySchedule, "amount_centavos" | "next_amount_centavos" | "next_amount_from">, date: string) =>
  a.next_amount_centavos != null && a.next_amount_from != null && date >= a.next_amount_from ? a.next_amount_centavos : a.amount_centavos;

type Pay = { salary: number; change: PayChange | null; allowances: PaySchedule[] };

/** Every payday not received yet, up to and including `until`. An auto allowance is the salary minus the dues, so it counts as its full share of the salary: the dues are taken off on their own. */
export function scheduledPay({ salary, change, allowances }: Pay, until: string): Dated[] {
  const payouts = allowances.reduce((n, a) => n + a.schedule_days.length, 0);
  const list: Dated[] = [];
  for (const a of allowances)
    for (let d = a.next_date; d <= until; d = nextPayday(d, a.schedule_days))
      list.push({ date: d, amount: a.auto_amount && salary > 0 ? Math.floor(salaryIn(d.slice(0, 7), salary, change) / payouts) : amountOn(a, d) });
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The same paydays, with each month after this one adding up to that month's salary when one is set, as in
 * projectMonths. Without it, a schedule entered twice would look like more money.
 */
export function expectedPay(pay: Pay, until: string, today: string): Dated[] {
  const list = scheduledPay(pay, until);
  if (pay.salary <= 0) return list;
  const months = new Map<string, Dated[]>();
  for (const p of list) months.set(p.date.slice(0, 7), [...(months.get(p.date.slice(0, 7)) ?? []), p]);
  return [...months].flatMap(([month, days]) => {
    if (month <= today.slice(0, 7)) return days;
    const salary = salaryIn(month, pay.salary, pay.change);
    const total = days.reduce((s, p) => s + p.amount, 0);
    let given = 0;
    return days.map((p, n) => {
      const amount = n === days.length - 1 ? salary - given : Math.floor((p.amount * salary) / total);
      given += amount;
      return { ...p, amount };
    });
  });
}

export type Ahead = {
  /** What can be spent each day. 0 when the money runs out even without spending. */
  perDay: number;
  /** The day that decides it: the payday the money is tightest before. With no pay after it, the last due. */
  day: string;
  /** Days to spread the money over, counting today. */
  days: number;
  /** In the wallets on that day if nothing is spent. Below zero: short by this much, on the first day it happens. */
  left: number;
  /** Pay counted up to that day. False when the limit is just before that day's pay lands. */
  afterPay: boolean;
};

/**
 * Goes day by day through the pay and the dues. Pay that lands on the day something is due can pay for it. Late dues
 * and pay not received yet count today. `balance` has the savings buffer taken off already.
 */
export function lookAhead({ balance, pays, dues, today }: { balance: number; pays: Dated[]; dues: Dated[]; today: string }): Ahead | null {
  const days = new Map<string, { pay: number; due: number }>();
  const add = (d: Dated, key: "pay" | "due") => {
    const date = d.date < today ? today : d.date;
    const day = days.get(date) ?? { pay: 0, due: 0 };
    day[key] += d.amount;
    days.set(date, day);
  };
  for (const p of pays) add(p, "pay");
  for (const d of dues) add(d, "due");

  let left = balance;
  let best: Ahead | null = null;
  for (const [day, { pay, due }] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const n = Math.max(daysBetween(today, day), 1);
    const consider = (afterPay: boolean) => {
      const perDay = Math.floor(left / n);
      if (!best || perDay < best.perDay) best = { perDay, day, days: n, left, afterPay };
    };
    // Money that comes later can't be spent before it is here.
    if (left < 0 && day > today) return { perDay: 0, day, days: n, left, afterPay: false };
    if (pay > 0 && day > today) consider(false);
    left += pay - due;
    if (due > 0) consider(true);
    if (left < 0) return { perDay: 0, day, days: n, left, afterPay: true };
  }
  return best;
}

type Point = { day: string; left: number };
export type LowPoint = {
  /** The day the wallets have the least, at the end of that day. */
  low: Point;
  /** The first day they go below zero. */
  short: Point | null;
};

/** How low the wallets go if nothing is spent except the dues. Counts days the same way as lookAhead. */
export function lowPoint({ balance, pays, dues, today }: { balance: number; pays: Dated[]; dues: Dated[]; today: string }): LowPoint {
  const days = new Map<string, number>([[today, 0]]);
  const add = (date: string, amount: number) => {
    const day = date < today ? today : date;
    days.set(day, (days.get(day) ?? 0) + amount);
  };
  for (const p of pays) add(p.date, p.amount);
  for (const d of dues) add(d.date, -d.amount);

  let left = balance;
  let low: Point | null = null;
  let short: Point | null = null;
  for (const [day, change] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    left += change;
    if (!low || left < low.left) low = { day, left };
    if (left < 0) short ??= { day, left };
  }
  return { low: low!, short };
}

export type ShortPlan = {
  /** Extra money needed in all, on top of the pay already planned. 0 when what is there is enough. */
  total: number;
  /** When: one line per month where more is needed. `day` is the first day in it the money runs out. */
  steps: { month: string; day: string; amount: number }[];
  /** The last day counted. */
  until: string;
};

/**
 * Spending `daily` every day: how much extra money that takes, and by when. Counts days the same way as lookAhead, so
 * nothing extra is needed for any amount up to its `perDay`. Money added once stays, so a later month only needs what
 * is still missing after the earlier ones.
 */
export function shortPlan({ balance, pays, dues, today, daily }: { balance: number; pays: Dated[]; dues: Dated[]; today: string; daily: number }): ShortPlan {
  // What each day adds to the wallets. Pay that lands on the day something is due can pay for it.
  const change = new Map<string, number>();
  const add = ({ date, amount }: Dated, sign: 1 | -1) => {
    const day = date < today ? today : date;
    change.set(day, (change.get(day) ?? 0) + sign * amount);
  };
  for (const p of pays) add(p, 1);
  for (const d of dues) add(d, -1);
  const until = [...change.keys()].reduce((a, b) => (b > a ? b : a), today);

  let left = balance;
  let total = 0;
  const steps: ShortPlan["steps"] = [];
  for (let day = today; day <= until; day = addDays(day, 1)) {
    left += change.get(day) ?? 0;
    // The last day only has to pay its dues, unless it is today.
    if (day < until || day === today) left -= daily;
    const extra = -left - total;
    if (extra <= 0) continue;
    total += extra;
    const last = steps.at(-1);
    if (last?.month === day.slice(0, 7)) last.amount += extra;
    else steps.push({ month: day.slice(0, 7), day, amount: extra });
  }
  return { total, steps, until };
}
