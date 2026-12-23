import type { Bill } from "./types.ts";

export type BillDue = { date: string; seq: number };

/** The due date `months` after `date`. Day 31 lands on the last day of short months. Mirrors public.next_bill_date in SQL. */
export function nextBillDate(date: string, dueDay: number, months: number): string {
  const [y, m] = date.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${first.toISOString().slice(0, 8)}${String(Math.min(dueDay, last)).padStart(2, "0")}`;
}

/** Payments left, or null when the bill has no end. */
export function billPaymentsLeft(b: Bill): number | null {
  return b.payments_total == null ? null : Math.max(b.payments_total - b.payments_made, 0);
}

/** Every unpaid due date up to and including `until`, late ones too. */
export function billDues(b: Bill, until: string): BillDue[] {
  const left = billPaymentsLeft(b) ?? Infinity;
  const dues: BillDue[] = [];
  for (let n = 0; n < left; n++) {
    const date = n === 0 ? b.next_due_date : nextBillDate(b.next_due_date, b.due_day, b.interval_months * n);
    if (date > until) break;
    dues.push({ date, seq: b.payments_made + n + 1 });
  }
  return dues;
}

/** Date of the last payment, or null when the bill has no end or is finished. */
export function billEnds(b: Bill): string | null {
  const left = billPaymentsLeft(b);
  if (!left) return null;
  return left === 1 ? b.next_due_date : nextBillDate(b.next_due_date, b.due_day, b.interval_months * (left - 1));
}

/** Unpaid bills that fall in one month ("2026-12"). */
export function billsInMonth(bills: Bill[], month: string): number {
  return bills.reduce(
    (sum, b) => sum + billDues(b, `${month}-31`).filter((d) => d.date.startsWith(month)).length * b.amount_centavos,
    0,
  );
}

/** "Monthly", "Every 3 mo" (short, to fit beside the due date), "Yearly" */
export function billRepeat(months: number): string {
  return months === 1 ? "Monthly" : months === 12 ? "Yearly" : `Every ${months} mo`;
}

/**
 * True when a due date alone can't say which day a bill repeats on: Feb 28 is either every 28th or every month
 * end. `was` and `dueDay` are the saved bill's. One due every 30th that lands on Feb 28 needs no question.
 */
export function asksMonthEnd(date: string, was?: string, dueDay?: number): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = Number(date.slice(8));
  if (day === 31 || nextBillDate(date, 31, 0) !== date) return false;
  return !(date === was && dueDay != null && dueDay > day && dueDay < 31);
}

/** The day of the month a bill repeats on. `monthEnd`: the answer, when it was asked. Null: leave the saved day alone. */
export function billDueDay(date: string, was: string | null, monthEnd: boolean | null): number | null {
  if (monthEnd) return 31;
  if (monthEnd == null && date === was) return null;
  return Number(date.slice(8));
}
