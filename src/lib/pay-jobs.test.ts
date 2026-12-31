import { test } from "node:test";
import assert from "node:assert/strict";
import { expectedPay } from "./ahead.ts";
import { coverUntil, payCover, readJobs, type Job } from "./pay-jobs.ts";

const today = "2026-12-31";
const both = { amount_centavos: 800000, schedule_days: [15, 31], next_date: "2026-12-31", auto_amount: false, next_amount_centavos: 730000, next_amount_from: "2027-02-01" };
const utang = (date: string, amount: number): Job => ({ bill: null, name: "Utang", date, amount });
const moto = (date: string): Job => ({ bill: "m", name: "ADV160", date, amount: 799500 });
const owed = [
  utang("2027-01-10", 112700), utang("2027-01-15", 213083), utang("2027-01-16", 174600), utang("2027-01-27", 266066),
  utang("2027-02-10", 112700), utang("2027-02-15", 213083), utang("2027-02-16", 174600), utang("2027-02-27", 266066),
  moto("2027-01-19"), moto("2027-02-19"), moto("2027-03-19"),
];
const jobs = { utang: 31, food: 31, bills: { m: 15 } };
const cover = (next_date = "2026-12-31", j = jobs, now = today, balance = 430036) => {
  const allowances = [{ ...both, next_date }];
  return payCover({ allowances, pays: expectedPay({ salary: 0, change: null, allowances }, coverUntil(now), now), jobs: j, owed, balance, today: now });
};

test("the 15th pays the motorcycle, the last day pays utang and food", () => {
  const c = cover();
  assert.deepEqual(c.map((x) => [x.date, x.money, x.left]), [
    [null, 430036, 430036],
    ["2026-12-31", 800000, 33551],
    ["2027-01-15", 800000, 500],
    ["2027-01-31", 800000, 33551],
    // The new pay is less than the motorcycle.
    ["2027-02-15", 730000, -69500],
  ]);
  assert.deepEqual(c[1].lines, [{ key: "utang", name: "Utang", dates: ["2027-01-10", "2027-01-15", "2027-01-16", "2027-01-27"], amount: 766449 }]);
  assert.deepEqual(c[1].food, { perDay: Math.floor(33551 / 31), until: "2027-01-31" });
  assert.equal(c[2].food, null);
  // Pay for food is due today, so what is there now has no days to last.
  assert.equal(c[0].food, null);
});

test("after a pay is received, its jobs come from the wallets", () => {
  const c = cover("2027-01-15", jobs, "2027-01-02", 1230036);
  assert.deepEqual([c[0].left, c[0].food], [1230036 - 766449, { perDay: Math.floor(463587 / 29), until: "2027-01-31" }]);
  assert.deepEqual(c.slice(1).map((x) => x.date), ["2027-01-15", "2027-01-31", "2027-02-15", "2027-02-28"]);
  assert.equal(c[1].lines[0].name, "ADV160");
});

test("nothing chosen, or a day that is no pay day any more: the last pay before each due date", () => {
  for (const j of [readJobs({}), { utang: 20, food: 20, bills: { m: 7 } }]) {
    const c = cover("2026-12-31", j as typeof jobs);
    assert.deepEqual(c[1].lines.map((l) => l.dates), [["2027-01-10"]]);
    assert.deepEqual(c[2].lines.map((l) => [l.name, l.dates.length]), [["Utang", 3], ["ADV160", 1]]);
    assert.ok(c.every((x) => x.food === null));
  }
});

test("one pay a month covers everything, and every due is counted once", () => {
  const allowances = [{ ...both, schedule_days: [31] }];
  const c = payCover({ allowances, pays: [{ date: "2026-12-31", amount: 800000 }], jobs: readJobs(null), owed, balance: 0, today, count: 3 });
  assert.equal(c.flatMap((x) => x.lines).reduce((s, l) => s + l.amount, 0), owed.reduce((s, o) => s + o.amount, 0));
  assert.equal(c[1].food?.until, "2027-01-31");
});

test("a saved setting that can't be used is left out", () => {
  assert.deepEqual(readJobs({ utang: "31", food: 0, bills: { a: 15, b: 40 } }), { utang: null, food: null, bills: { a: 15 } });
  assert.deepEqual(readJobs([]), { utang: null, food: null, bills: {} });
});
