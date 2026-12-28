import { billDues, nextBillDate } from "./bills.ts";
import { availableCredit, type LenderCredit } from "./credit.ts";
import { addDays } from "./dates.ts";
import { duesByMonth, type Due, type PayChange } from "./budget.ts";
import type { Bill } from "./types.ts";

// Paying with SPayLater or TikTok PayLater. It's credit: no wallet goes down until a bill is paid.
// Each lender sends one bill a month, and a purchase adds its share to the bills of the months it is paid over.

/** The ones offered in "Paid from", and the due day used until there is an utang to copy it from. */
const PAY_LATER = [
  { match: /^s ?pay ?later\b|\bshopee\b.*\bpay ?later\b/, dueDay: 15 },
  { match: /\btik ?tok\b.*\bpay ?later\b/, dueDay: 16 },
];
const known = (name: string) => {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return PAY_LATER.find((p) => p.match.test(s));
};

export const isPayLater = (name: string) => known(name) != null;

/** Marks a pay-later lender in the wallet_id field. */
export const LATER_PREFIX = "later:";

/** Lenders bill about this many days before the due date, so a purchase closer than this goes to the next bill. */
const BILLED_DAYS_BEFORE = 10;

export type PayLaterLender = { id: string; name: string; available: number | null;
  /** Day of the month its bills are due. Null: nothing owed yet to copy it from. */
  dueDay: number | null;
  /** Unpaid now, by month: { "2027-01": 22758 } */
  bills: Record<string, number>;
};
export type PayLater = {
  lenders: PayLaterLender[];
  /** What is already due per month, bills included, like "Dues by month" on Home. */
  months: Record<string, number>;
  salary: number;
  payChange: PayChange | null;
  /** The most utang to have due in a month. 0: no salary set. */
  cap: number;
};

type LaterUtang = { lender_id: string; installments: { amount_centavos: number; status: string; due_date: string }[] };
type Line = { lender_id: string; limit_centavos: number; balance_centavos: number };

/** The pay-later lenders, or just `lenderId`, which can be any lender. `dues` are unpaid installments and credit line minimums. Bills are added for as long as the longest plan runs. */
export function payLaterOptions({ lenders, utangs, lines, dues, bills, salary, payChange, cap, today, lenderId }: {
  lenders: LenderCredit[];
  utangs: LaterUtang[];
  lines: Line[];
  dues: Due[];
  bills: Bill[];
  salary: number;
  payChange: PayChange | null;
  cap: number;
  today: string;
  lenderId?: string;
}): PayLater {
  const billed = bills.flatMap((b) => billDues(b, nextBillDate(today, 31, 14), today).map((d) => ({ due_date: d.date, amount_centavos: b.amount_centavos })));
  const credit = new Map(availableCredit(lenders, utangs, lines).rows.map((r) => [r.id, r.available]));
  return {
    lenders: lenders.flatMap((l) => {
      const p = known(l.name);
      if (lenderId ? l.id !== lenderId : !p) return [];
      const mine = utangs.filter((u) => u.lender_id === l.id).flatMap((u) => u.installments);
      const last = mine.map((i) => i.due_date).sort().at(-1);
      return [{ id: l.id, name: l.name, available: credit.get(l.id) ?? null, dueDay: last ? Number(last.slice(8)) : (p?.dueDay ?? null), bills: Object.fromEntries(duesByMonth(mine.filter((i) => i.status !== "paid"))) }];
    }),
    months: Object.fromEntries(duesByMonth([...dues, ...billed])),
    salary,
    payChange,
    cap,
  };
}

/** Best guess of when a purchase or loan is first due. The form lets you correct it. */
export function firstLaterDue(boughtOn: string, dueDay: number | null): string {
  if (dueDay == null) return nextBillDate(boughtOn, Number(boughtOn.slice(8)), 1);
  const earliest = addDays(boughtOn, BILLED_DAYS_BEFORE);
  for (let n = 0; ; n++) {
    const due = nextBillDate(boughtOn, dueDay, n);
    if (due > earliest) return due;
  }
}

/** Last day of a date's month. */
export const monthEnd = (date: string) => nextBillDate(date, 31, 0);
