import { test } from "node:test";
import assert from "node:assert/strict";
import { limitState, readLimits, spendByMonth, type SpendRow, dailyAverage } from "./spending.ts";

let n = 0;
const row = (occurred_on: string, category: string | null, amount_centavos: number, type = "expense"): SpendRow => ({ id: String(n++), type, category, amount_centavos, occurred_on, note: null });

test("spending is added up per month and category, most first", () => {
  const [nov, dec] = spendByMonth(
    [row("2026-12-01", "Food", 10050), row("2026-12-31", "Food", 5), row("2026-12-02", "Transport", 30000), row("2026-12-03", null, 100), row("2026-12-04", "Other", 50), row("2026-11-30", "Food", 7)],
    {},
    "2026-12",
  );
  assert.deepEqual([nov.month, nov.total], ["2026-11", 7]);
  assert.equal(dec.total, 40205);
  assert.deepEqual(dec.categories.map((c) => [c.name, c.total, c.share]), [["Transport", 30000, 75], ["Food", 10055, 25], ["Other", 150, 0]]);
  assert.deepEqual(dec.categories[1].rows.map((r) => r.occurred_on), ["2026-12-31", "2026-12-01"]);
});

test("utang and bill payments are not spending", () => {
  const [m] = spendByMonth([row("2026-12-01", "bill", 500, "payment"), row("2026-12-01", "utang", 900, "payment"), row("2026-12-01", "Bills", 40)], {}, "2026-12");
  assert.deepEqual([m.total, m.bills, m.utang], [40, 500, 900]);
});

test("a bill with a category is spending there, and not counted twice", () => {
  const load = { ...row("2026-12-05", "bill", 9900, "payment"), spend_as: "Load & internet" };
  const [m] = spendByMonth([load, row("2026-12-06", "Load & internet", 5000), row("2026-12-07", "bill", 500, "payment")], { "Load & internet": 20000 }, "2026-12");
  assert.deepEqual([m.total, m.bills, m.utang], [14900, 500, 0]);
  assert.deepEqual(m.categories.map((c) => [c.name, c.total, c.limit]), [["Load & internet", 14900, 20000]]);
});

test("this month is always there, and a limit shows before anything is spent", () => {
  const [m] = spendByMonth([], { Food: 300000 }, "2026-12");
  assert.deepEqual(m.categories.map((c) => [c.name, c.total, c.share, c.limit]), [["Food", 0, 0, 300000]]);
});

test("limits: exactly at the limit is not over", () => {
  assert.deepEqual([limitState(79, 100), limitState(80, 100), limitState(100, 100), limitState(101, 100)], ["ok", "near", "near", "over"]);
  assert.deepEqual(readLimits({ Food: 100, Fun: 0, School: 1.5, Health: "9" }), { Food: 100 });
  assert.deepEqual([readLimits(null), readLimits([5])], [{}, {}]);
});

test("what was spent a day lately leaves today out, and needs 3 days", () => {
  const row = (occurred_on: string, amount_centavos: number) => ({ occurred_on, amount_centavos });
  const rows = [row("2026-12-28", 10000), row("2026-12-30", 14100), row("2026-12-31", 99900)];
  assert.deepEqual(dailyAverage(rows, "2026-12-31"), { perDay: 8033, from: "2026-12-28", days: 3 });
  assert.equal(dailyAverage(rows, "2026-12-30"), null);
  assert.equal(dailyAverage([], "2026-12-31"), null);
});
