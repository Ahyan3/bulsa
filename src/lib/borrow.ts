import { expectedPay, lookAhead, lowPoint, type Dated, type LowPoint, type PaySchedule } from "./ahead.ts";
import { billDues } from "./bills.ts";
import { duesByMonth, monthsOverCap, type Due, type PayChange } from "./budget.ts";
import { formatDate } from "./dates.ts";
import { formatPeso } from "./money.ts";
import type { Bill } from "./types.ts";

// What a new loan does to the wallets: how low they go, on which day, and what is left to spend a day. The money
// borrowed counts as already spent, because that is what it is borrowed for. All amounts are integer centavos.

/** Everything known about the money ahead. */
export type Outlook = {
  /** In the wallets that count. */
  balance: number;
  /** Savings buffer, kept out of all of this. */
  buffer: number;
  salary: number;
  change: PayChange | null;
  allowances: PaySchedule[];
  /** Unpaid installments and credit line minimums. */
  dues: Due[];
  bills: Bill[];
};

export type Impact = { before: LowPoint; after: LowPoint; perDay: { before: number; after: number }; buffer: number };

const dated = (d: Due): Dated => ({ date: d.due_date, amount: d.amount_centavos });

function ahead(o: Outlook, loan: Dated[], until: string, today: string) {
  const all = {
    balance: o.balance - o.buffer,
    pays: expectedPay(o, until, today),
    dues: [...o.dues.map(dated), ...o.bills.flatMap((b) => billDues(b, until, today).map((d) => ({ date: d.date, amount: b.amount_centavos }))), ...loan],
    today,
  };
  return { low: lowPoint(all), perDay: lookAhead(all)?.perDay ?? 0 };
}

/** End of the last month with utang or a payment of the loan. Bills can go on for years, so they stop there too. */
const lastMonth = (o: Outlook, loan: Dated[], today: string) =>
  `${[today, ...o.dues.map((d) => d.due_date), ...loan.map((p) => p.date)].reduce((a, b) => (b > a ? b : a)).slice(0, 7)}-31`;

/** Null without an allowance schedule: when money comes in isn't known, so neither is how low it goes. */
export function loanImpact(o: Outlook, loan: Dated[], today: string): Impact | null {
  if (!o.allowances.length || !loan.length) return null;
  const until = lastMonth(o, loan, today);
  const [before, after] = [ahead(o, [], until, today), ahead(o, loan, until, today)];
  return { before: before.low, after: after.low, perDay: { before: before.perDay, after: after.perDay }, buffer: o.buffer };
}

/** How low the wallets go as things are now. */
export const lowNow = (o: Outlook, today: string): LowPoint | null => (o.allowances.length ? ahead(o, [], lastMonth(o, [], today), today).low : null);

/** What to warn about before saving a loan. `overCap`: the first month it puts over the utang cap. A cap of 0 is no cap. */
export function checkLoan(o: Outlook, loan: Dated[], cap: number, today: string) {
  const months = duesByMonth(loan.map((p) => ({ due_date: p.date, amount_centavos: p.amount })));
  const over = cap > 0 ? monthsOverCap([...o.dues, ...loan.map((p) => ({ due_date: p.date, amount_centavos: p.amount }))], cap) : [];
  const impact = loanImpact(o, loan, today);
  return { impact, short: impact?.after.short != null, overCap: over.find((m) => months.has(m.month)) ?? null };
}

const on = (p: { day: string }) => formatDate(p.day, true);

/** The low point in one sentence. `would`: with a loan that isn't taken yet. */
export function lowText({ low, short }: LowPoint, would: boolean): string {
  if (!short) return `Your wallets ${would ? "would go" : "go"} as low as ${formatPeso(low.left)} on ${on(low)}, if you spend only on dues.`;
  const worse = low.left < short.left ? ` By ${on(low)} it grows to ${formatPeso(-low.left)}.` : "";
  return `You${would ? "'d" : ""} run short by ${formatPeso(-short.left)} on ${on(short)}, even if you spend only on dues.${worse}`;
}

/** What it is without the loan, and what is left to spend a day. */
export function compareText({ before, after, perDay }: Impact): string[] {
  return [
    before.short
      ? `Without it, you already run short by ${formatPeso(-before.short.left)} on ${on(before.short)}.`
      : `Without it, the lowest is ${formatPeso(before.low.left)} on ${on(before.low)}.`,
    ...(perDay.after < perDay.before && !after.short ? [`Safe to spend drops from ${formatPeso(perDay.before)} to ${formatPeso(perDay.after)} a day.`] : []),
  ];
}
