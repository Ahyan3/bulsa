import { test } from "node:test";
import assert from "node:assert/strict";
import { borrowingRoom, dueNow, groupByMonth, monthsOverCap, suggestedAllowance, utangCap } from "./budget.ts";
import { addMonths, planInstallments } from "./schedule.ts";

const s = { monthly_salary_centavos: 2000000, utang_cap_percent: 30, savings_percent: 10 }; // ₱20,000

test("cap and suggested allowance", () => {
  assert.equal(utangCap(s), 600000);
  // ₱20,000 - ₱4,000 dues - ₱2,000 savings = ₱14,000 over 2 payouts
  assert.deepEqual(suggestedAllowance(s, 400000, 2), { spendable: 1400000, perPayout: 700000 });
  assert.equal(suggestedAllowance(s, 2500000, 2).perPayout, 0);
});

test("months over cap and borrowing room", () => {
  const dues = [
    { due_date: "2026-12-15", amount_centavos: 400000 },
    { due_date: "2026-12-30", amount_centavos: 300000 },
    { due_date: "2027-01-15", amount_centavos: 200000 },
  ];
  assert.deepEqual(monthsOverCap(dues, 600000), [{ month: "2026-12", total: 700000 }]);
  assert.equal(borrowingRoom(s, dues, "2027-01"), 400000);
  assert.equal(borrowingRoom(s, dues, "2026-12"), 0);
});

test("dues are grouped by month, nearest first, across a year change", () => {
  const groups = groupByMonth([
    { date: "2027-02-10", amount: 112700 },
    { date: "2027-01-15", amount: 190330 },
    { date: "2026-12-27", amount: 148000 },
    { date: "2027-01-10", amount: 12700 },
  ]);
  assert.deepEqual(groups.map((g) => [g.month, g.total]), [["2026-12", 148000], ["2027-01", 203030], ["2027-02", 112700]]);
  assert.deepEqual(groups[1].dues.map((d) => d.date), ["2027-01-10", "2027-01-15"]);
});

test("schedule matches SQL create_utang", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2026-11-30", 3), "2027-02-28");
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  const p = planInstallments(100000, 3, "monthly", "2027-01-31");
  assert.deepEqual(p.map((x) => x.amount_centavos), [33333, 33333, 33334]);
  assert.deepEqual(p.map((x) => x.due_date), ["2027-01-31", "2027-02-28", "2027-03-31"]);
  assert.deepEqual(planInstallments(210000, 2, "15d", "2026-12-15").map((x) => x.due_date), ["2026-12-15", "2026-12-30"]);
});

import { cleanExtracted } from "./extract.ts";
test("cleanExtracted keeps only valid values", () => {
  assert.deepEqual(
    cleanExtracted("utang", {
      lender: "BillEase", principal: "₱3,000.00", total: "3420.5", count: 3, frequency: "weekly",
      start_date: "2026-12-01", first_due_date: "Jan 5", title: null,
    }),
    { lender: "BillEase", principal: "3000.00", total: "3420.5", count: "3", start_date: "2026-12-01" },
  );
});

test("due now: utang and bills of this month with late ones, or of the next month that has some", () => {
  const due = (due_date: string, amount_centavos: number) => ({ due_date, amount_centavos });
  const utang = [due("2027-01-10", 100), due("2026-12-28", 50), due("2027-01-31", 25), due("2027-02-01", 9)];
  assert.deepEqual(dueNow(utang, [due("2027-01-05", 40), due("2027-02-05", 40)], "2027-01"), { month: "2027-01", utang: 175, bills: 40 });
  assert.deepEqual(dueNow([due("2027-02-10", 300), due("2027-01-10", 200)], [due("2027-01-31", 7)], "2026-12"), { month: "2027-01", utang: 200, bills: 7 });
  // A bill alone is enough to stay on a month.
  assert.deepEqual(dueNow([due("2027-01-10", 200)], [due("2026-12-31", 7)], "2026-12"), { month: "2026-12", utang: 0, bills: 7 });
  assert.deepEqual(dueNow([], [], "2026-12"), { month: "2026-12", utang: 0, bills: 0 });
});
