import { test } from "node:test";
import assert from "node:assert/strict";
import { projectMonths } from "./projection.ts";

const base = { balance: 500000, buffer: 0, salary: 0, allowances: [], dueMonths: [], today: "2026-12-28" };
const allowance = { amount_centavos: 800000, schedule_days: [31], next_date: "2026-12-31", auto_amount: false };
const left = (p: ReturnType<typeof projectMonths>) => p.map((m) => [m.month, m.left]);

test("carries on month by month, through months with nothing due", () => {
  const p = projectMonths({
    ...base,
    salary: 1600000,
    allowances: [allowance],
    dueMonths: [{ month: "2027-01", total: 1700000 }, { month: "2027-03", total: 1000000 }],
  });
  // This month only gets the allowance still to come, later months the whole salary.
  assert.deepEqual(p.map((m) => [m.pay, m.due]), [[800000, 0], [1600000, 1700000], [1600000, 0], [1600000, 1000000]]);
  assert.deepEqual(left(p), [["2026-12", 1300000], ["2027-01", 1200000], ["2027-02", 2800000], ["2027-03", 3400000]]);
});

test("goes below zero when the dues are more, and takes the buffer off once", () => {
  const dueMonths = [{ month: "2027-01", total: 400000 }, { month: "2027-02", total: 400000 }];
  assert.deepEqual(left(projectMonths({ ...base, buffer: 50000, dueMonths })), [["2026-12", 450000], ["2027-01", 50000], ["2027-02", -350000]]);
});

test("late dues and allowances not received yet count this month", () => {
  const p = projectMonths({
    ...base,
    allowances: [{ ...allowance, schedule_days: [15, 30], next_date: "2026-11-30" }],
    dueMonths: [{ month: "2026-11", total: 100000 }, { month: "2026-12", total: 200000 }],
  });
  assert.deepEqual(p, [{ month: "2026-12", pay: 2400000, due: 300000, left: 2600000 }]);
});

test("an allowance already received this month isn't counted again", () => {
  const p = projectMonths({ ...base, allowances: [{ ...allowance, next_date: "2027-01-31" }], dueMonths: [{ month: "2027-02", total: 0 }] });
  assert.deepEqual(p.map((m) => m.pay), [0, 800000, 800000]);
});

test("an auto allowance counts as its share of the salary, so dues are taken off once", () => {
  const p = projectMonths({
    ...base,
    today: "2026-12-10",
    salary: 1600000,
    allowances: [{ ...allowance, amount_centavos: 300000, schedule_days: [15, 30], next_date: "2026-12-15", auto_amount: true }],
    dueMonths: [{ month: "2026-12", total: 1000000 }],
  });
  assert.deepEqual(p, [{ month: "2026-12", pay: 1600000, due: 1000000, left: 1100000 }]);
});

test("reaches a due on the last day of a short month's schedule", () => {
  const p = projectMonths({ ...base, today: "2027-01-31", allowances: [{ ...allowance, next_date: "2027-01-31" }], dueMonths: [{ month: "2027-03", total: 0 }] });
  assert.deepEqual(p.map((m) => m.pay), [800000, 800000, 800000]);
});
