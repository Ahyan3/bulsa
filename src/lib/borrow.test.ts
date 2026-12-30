import assert from "node:assert/strict";
import { test } from "node:test";
import { checkLoan, compareText, loanImpact, lowNow, lowText, type Outlook } from "./borrow.ts";

const today = "2026-12-30";
const pay = (day: number, next_date: string) => ({ amount_centavos: 800000, schedule_days: [day], next_date, auto_amount: false });
const o: Outlook = {
  balance: 500000,
  buffer: 0,
  salary: 1600000,
  change: null,
  allowances: [pay(31, "2026-12-31"), pay(15, "2027-01-15")],
  dues: [{ due_date: "2027-01-28", amount_centavos: 1000000 }],
  bills: [{ id: "b", name: "Rent", amount_centavos: 700000, interval_months: 1, interval_days: null, due_day: 19, next_due_date: "2027-01-19", payments_total: null, payments_made: 0 }],
};
const months = (amount: number) => ["2027-01-27", "2027-02-27"].map((date) => ({ date, amount }));

test("a loan the wallets can carry shows the new low point", () => {
  // 5,000 + 8,000 + 8,000 − 7,000 − 10,000 = 4,000 on Jan 28, and 1,000 less with the first payment.
  const i = loanImpact(o, months(100000), today)!;
  assert.deepEqual(i.before, { low: { day: "2027-01-28", left: 400000 }, short: null });
  assert.deepEqual(i.after, { low: { day: "2027-01-28", left: 300000 }, short: null });
  assert.ok(i.perDay.after < i.perDay.before);
  assert.equal(lowText(i.after, true), "Your wallets would go as low as ₱3,000.00 on Thu, Jan 28, 2027, if you spend only on dues.");
  assert.equal(compareText(i)[0], "Without it, the lowest is ₱4,000.00 on Thu, Jan 28, 2027.");
  assert.equal(checkLoan(o, months(100000), 0, today).short, false);
});

test("a loan that leaves them short says when and by how much", () => {
  const c = checkLoan(o, months(500000), 0, today);
  assert.equal(c.short, true);
  assert.deepEqual(c.impact!.after.short, { day: "2027-01-28", left: -100000 });
  assert.match(lowText(c.impact!.after, true), /^You'd run short by ₱1,000\.00 on Thu, Jan 28, 2027/);
  assert.equal(compareText(c.impact!).length, 1);
});

test("already short without it, and getting worse", () => {
  const poor = { ...o, balance: 50000 };
  const i = loanImpact(poor, months(1000000), today)!;
  assert.match(lowText(i.after, true), /By Sat, Feb 27, 2027 it grows to/);
  assert.match(compareText(i)[0], /^Without it, you already run short by ₱500\.00/);
  assert.match(lowText(lowNow(poor, today)!, false), /^You run short by ₱500\.00/);
});

test("the savings buffer is kept, and late dues count today", () => {
  assert.equal(lowNow({ ...o, buffer: 100000 }, today)!.low.left, 300000);
  assert.deepEqual(lowNow({ ...o, dues: [{ due_date: "2026-12-01", amount_centavos: 600000 }] }, today)!.short, { day: today, left: -100000 });
});

test("without an allowance schedule only the cap is checked, and 0 is no cap", () => {
  const none = { ...o, allowances: [] };
  assert.deepEqual(checkLoan(none, months(100000), 0, today), { impact: null, short: false, overCap: null });
  assert.deepEqual(checkLoan(none, months(100000), 1099999, today).overCap, { month: "2027-01", total: 1100000 });
  // February alone goes over, but January was already over without this loan.
  assert.equal(checkLoan(none, [{ date: "2027-02-27", amount: 1 }], 900000, today).overCap, null);
});
