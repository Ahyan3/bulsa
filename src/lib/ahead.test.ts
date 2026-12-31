import { test } from "node:test";
import assert from "node:assert/strict";
import { amountOn, expectedPay, lookAhead, shortPlan } from "./ahead.ts";
import { addDays, daysBetween } from "./dates.ts";
import { projectMonths } from "./projection.ts";

const today = "2026-12-28";
const day15 = { amount_centavos: 800000, schedule_days: [15], next_date: "2027-01-15", auto_amount: false };
const day31 = { ...day15, schedule_days: [31], next_date: "2026-12-31" };
const due = (date: string, amount: number) => ({ date, amount });
const change = { salary: 1300000, from: "2027-02-01" };
const cut = { next_amount_centavos: 650000, next_amount_from: "2027-02-01" };

test("a tight day months away lowers what is safe today", () => {
  const pays = expectedPay({ salary: 1600000, change, allowances: [{ ...day31, ...cut }, { ...day15, ...cut }] }, "2027-03-31", today);
  assert.deepEqual(pays.map((p) => p.amount), [800000, 800000, 800000, 650000, 650000, 650000, 650000]);
  const dues = [due("2027-01-19", 1741549), due("2027-02-19", 1721149), due("2027-03-28", 1256220)];
  const a = lookAhead({ balance: 522233, pays, dues, today });
  // 522233 + 800000 × 3 + 650000 × 3 − the dues, over the 93 days until the pay on Mar 31.
  assert.deepEqual(a, { perDay: 1648, day: "2027-03-31", days: 93, left: 153315, afterPay: false });
});

test("money that comes later can't be spent now", () => {
  assert.deepEqual(lookAhead({ balance: 30000, pays: [due("2026-12-31", 800000)], dues: [], today }), { perDay: 10000, day: "2026-12-31", days: 3, left: 30000, afterPay: false });
});

test("short: the first day the money runs out", () => {
  const pays = [due("2026-12-31", 100000)];
  assert.deepEqual(lookAhead({ balance: 50000, pays, dues: [due("2027-01-05", 200000), due("2027-01-09", 900000)], today }), { perDay: 0, day: "2027-01-05", days: 8, left: -50000, afterPay: true });
  // Not even until payday, when the savings buffer is more than the wallets.
  assert.equal(lookAhead({ balance: -1, pays, dues: [], today })?.left, -1);
});

test("pay on the same day pays for the due, and late ones count today", () => {
  assert.equal(lookAhead({ balance: 30000, pays: [due("2026-12-31", 100000)], dues: [due("2026-12-31", 90000)], today })?.left, 30000);
  assert.deepEqual(lookAhead({ balance: 10000, pays: [due("2026-12-15", 20000)], dues: [due("2026-12-20", 25000)], today }), { perDay: 5000, day: today, days: 1, left: 5000, afterPay: true });
  assert.equal(lookAhead({ balance: 10000, pays: [], dues: [], today }), null);
});

test("each later month adds up to the salary, even with a schedule entered twice", () => {
  const twice = expectedPay({ salary: 1600000, change, allowances: [day31, day15, { ...day31, next_date: "2027-01-31" }] }, "2027-02-28", today);
  const total = (m: string) => twice.filter((p) => p.date.startsWith(m)).reduce((s, p) => s + p.amount, 0);
  assert.deepEqual([total("2026-12"), total("2027-01"), total("2027-02")], [800000, 1600000, 1300000]);
});

test("ends a month with the same amount as the month projection", () => {
  const allowances = [{ ...day31, ...cut }, { ...day15, auto_amount: true }];
  const dueMonths = [{ month: "2027-01", total: 500000 }, { month: "2027-03", total: 700000 }];
  const pay = { salary: 1600000, change, allowances };
  const pays = expectedPay(pay, "2027-03-31", today);
  const left = pays.reduce((s, p) => s + p.amount, 522233) - 1200000;
  assert.equal(projectMonths({ balance: 522233, buffer: 0, ...pay, dueMonths, today }).at(-1)?.left, left);
});

test("a pay change counts from its first payday", () => {
  const a = { ...day31, ...cut };
  assert.deepEqual([amountOn(a, "2027-01-31"), amountOn(a, "2027-02-15"), amountOn(day31, "2027-02-15")], [800000, 650000, 800000]);
});

test("short-month plan: how much extra a daily amount takes, and by when", () => {
  const pays = [due("2027-01-15", 100000), due("2027-02-15", 100000), due("2027-03-15", 500000)];
  const dues = [due("2027-01-19", 90000), due("2027-02-19", 110000)];
  // 50,000 at 5,000 a day runs out on the 11th day, Jan 7. January has 35 days from here: 50,000 + 100,000 − 90,000 − 175,000.
  const plan = shortPlan({ balance: 50000, pays, dues, today, daily: 5000 });
  assert.deepEqual(plan.steps, [
    { month: "2027-01", day: "2027-01-07", amount: 115000 },
    { month: "2027-02", day: "2027-02-01", amount: 150000 },
    { month: "2027-03", day: "2027-03-01", amount: 70000 },
  ]);
  assert.equal(plan.total, 335000);
  assert.equal(plan.until, "2027-03-15");
  // With that much more from the start, the same amount a day is just covered.
  assert.equal(shortPlan({ balance: 50000 + plan.total, pays, dues, today, daily: 5000 }).total, 0);
  assert.equal(shortPlan({ balance: 50000 + plan.total - 1, pays, dues, today, daily: 5000 }).total, 1);
});

test("short-month plan: nothing extra up to what is safe a day, something right above it", () => {
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 300; i++) {
    const list = (n: number, max: number) => Array.from({ length: n }, () => due(addDays(today, rand(120) - 5), 1 + rand(max)));
    const [balance, pays, dues] = [rand(400000), list(1 + rand(6), 300000), list(1 + rand(8), 200000)];
    const all = { balance, pays, dues, today };
    const safe = lookAhead(all)!;
    if (safe.left >= 0) {
      assert.equal(shortPlan({ ...all, daily: safe.perDay }).total, 0);
      assert.ok(shortPlan({ ...all, daily: safe.perDay + 1 }).total > 0);
    } else assert.equal(shortPlan({ ...all, daily: 0 }).steps[0].day, safe.day);
    // Added by each date, the extra money is enough: no day in between goes below zero.
    const daily = safe.perDay + 1 + rand(5000);
    const plan = shortPlan({ ...all, daily });
    const more = plan.steps.map((s) => due(s.day, s.amount));
    let left = balance;
    for (let n = 0; n <= daysBetween(today, plan.until); n++) {
      const day = addDays(today, n);
      const on = (x: { date: string; amount: number }[]) => x.filter((d) => (d.date < today ? today : d.date) === day).reduce((s, d) => s + d.amount, 0);
      left += on(pays) + on(more) - on(dues);
      if (day < plan.until) left -= daily;
      assert.ok(left >= 0, `day ${day} of run ${i}: ${left}`);
    }
  }
});

test("one schedule twice a month counts the same as two", () => {
  const pay = (allowances: Parameters<typeof expectedPay>[0]["allowances"]) => expectedPay({ salary: 0, change: null, allowances }, "2027-03-31", today);
  const both = { ...day31, schedule_days: [15, 31], ...cut };
  assert.deepEqual(pay([both]), pay([{ ...day31, ...cut }, { ...day15, ...cut }]));
  assert.deepEqual(pay([both]).map((p) => p.date), ["2026-12-31", "2027-01-15", "2027-01-31", "2027-02-15", "2027-02-28", "2027-03-15", "2027-03-31"]);
});
