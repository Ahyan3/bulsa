import { test } from "node:test";
import assert from "node:assert/strict";
import { asksMonthEnd, billDueDay, billDues, billEnds, billPaymentsLeft, billRepeat, billsInMonth, nextBillDate } from "./bills.ts";
import type { Bill } from "./types.ts";

const adv: Bill = {
  id: "a", name: "ADV160", amount_centavos: 800000, interval_months: 1, due_day: 19,
  next_due_date: "2027-01-19", payments_total: 36, payments_made: 1,
};
const claude: Bill = { ...adv, id: "c", name: "Claude Pro", amount_centavos: 100000, due_day: 24, next_due_date: "2026-12-24", payments_total: null, payments_made: 0 };

test("next bill date matches SQL next_bill_date", () => {
  assert.equal(nextBillDate("2027-01-31", 31, 1), "2027-02-28");
  assert.equal(nextBillDate("2027-02-28", 31, 1), "2027-03-31");
  assert.equal(nextBillDate("2026-12-24", 24, 1), "2027-01-24");
  assert.equal(nextBillDate("2028-02-29", 29, 12), "2029-02-28");
});

test("a bill with an end counts down to its last payment", () => {
  assert.equal(billPaymentsLeft(adv), 35);
  assert.equal(billEnds(adv), "2029-11-19");
  const all = billDues(adv, "2040-01-01");
  assert.equal(all.length, 35);
  assert.deepEqual(all.at(-1), { date: "2029-11-19", seq: 36 });
  const done = { ...adv, payments_made: 36 };
  assert.deepEqual(billDues(done, "2040-01-01"), []);
  assert.equal(billEnds(done), null);
});

test("a late bill counts together with the one after it", () => {
  assert.deepEqual(billDues(claude, "2027-01-30").map((d) => d.date), ["2026-12-24", "2027-01-24"]);
  assert.deepEqual(billDues(claude, "2026-12-23"), []);
  assert.equal(billEnds(claude), null);
});

test("bills due in a month", () => {
  assert.equal(billsInMonth([adv, claude], "2026-12"), 100000);
  assert.equal(billsInMonth([adv, claude], "2027-01"), 900000);
  assert.equal(billsInMonth([{ ...claude, interval_months: 12 }], "2027-01"), 0);
});

test("a custom interval carries through due dates, totals and the end", () => {
  const b: Bill = { ...adv, interval_months: 5, due_day: 31, next_due_date: "2027-01-31", payments_total: 3, payments_made: 0 };
  assert.deepEqual(billDues(b, "2030-01-01").map((d) => d.date), ["2027-01-31", "2027-06-30", "2027-11-30"]);
  assert.equal(billEnds(b), "2027-11-30");
  assert.equal(billsInMonth([b], "2027-06"), 800000);
  assert.equal(billsInMonth([b], "2027-05"), 0);
  assert.equal(billRepeat(b), "Every 5 mo");
});

test("month end is asked about, not guessed", () => {
  assert.ok(asksMonthEnd("2027-02-28") && asksMonthEnd("2027-04-30"));
  assert.ok(!asksMonthEnd("2028-02-28") && !asksMonthEnd("2027-01-31") && !asksMonthEnd("2027-04-15") && !asksMonthEnd(""));
  assert.ok(asksMonthEnd("2027-02-28", "2027-02-28", 31) && asksMonthEnd("2027-02-28", "2027-02-28", 28));
  assert.ok(!asksMonthEnd("2027-02-28", "2027-02-28", 30));
  assert.equal(billDueDay("2027-04-30", null, true), 31);
  assert.equal(billDueDay("2027-04-30", null, false), 30);
  assert.equal(billDueDay("2027-04-15", null, null), 15);
  assert.equal(billDueDay("2027-02-28", "2027-02-28", null), null);
  assert.equal(billDueDay("2027-02-28", "2027-02-28", false), 28);
  assert.equal(billDueDay("2027-03-05", "2027-02-28", null), 5);
});

test("a bill by the day counts from the day it is paid", () => {
  const load: Bill = { ...claude, name: "Load", amount_centavos: 9900, interval_days: 15, due_day: 1, next_due_date: "2027-01-01" };
  const dates = (b: Bill, until: string, today: string) => billDues(b, until, today).map((d) => d.date);
  assert.deepEqual(dates(load, "2027-01-31", "2026-12-28"), ["2027-01-01", "2027-01-16", "2027-01-31"]);
  assert.equal(billsInMonth([load], "2027-01", "2026-12-28"), 29700);
  assert.equal(billRepeat(load), "Every 15 days");
  // 20 days late is one to buy, not two. The ones after count from today.
  assert.deepEqual(dates(load, "2027-02-10", "2027-01-21"), ["2027-01-01", "2027-02-05"]);
  assert.equal(billEnds({ ...load, payments_total: 3 }, "2026-12-28"), "2027-01-31");
  assert.equal(billEnds({ ...load, payments_total: 1 }, "2027-01-21"), "2027-01-01");
});
