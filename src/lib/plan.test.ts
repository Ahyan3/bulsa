import { test } from "node:test";
import assert from "node:assert/strict";
import { lastDueDate, monthsBetween, planDebts, runPlan, type PlanDebt } from "./plan.ts";

const today = "2026-12-27";
const utang = (id: string, dues: [string, number, string?][]) => ({
  id,
  title: `${id} title`,
  monthly_bills: true,
  lender: { name: id },
  installments: dues.map(([due_date, amount_centavos, status = "upcoming"]) => ({ due_date, amount_centavos, status })),
});
const line = (balance: number, min: number) => ({ id: "line", name: "GCredit", balance_centavos: balance, min_due_centavos: min, due_day: 31, next_due_date: "2027-01-31", lender: { name: "GCash" } });
const big = utang("big", [["2026-12-10", 1000, "paid"], ["2027-01-10", 1000], ["2027-02-10", 1000], ["2027-03-10", 1000], ["2027-04-10", 1000]]);
const small = utang("small", [["2027-01-15", 500], ["2027-02-15", 500]]);
const paidIn = (debts: PlanDebt[], opts: { extra: number; keep: boolean }) => runPlan(debts, { ...opts, today });

test("credit lines first, then the smallest left; paid ones are gone", () => {
  const debts = planDebts([big, small, utang("done", [["2026-12-01", 100, "paid"]])], [line(9000, 3000)]);
  assert.deepEqual(debts.map((d) => [d.id, d.left]), [["line", 9000], ["small", 1000], ["big", 4000]]);
  assert.deepEqual(debts[0].dues.map((d) => d.due_date), ["2027-01-31", "2027-02-28", "2027-03-31"]);
  assert.deepEqual(planDebts([], [line(0, 3000)]), []);
});

test("paying only the dues follows the schedule exactly", () => {
  const debts = planDebts([big, small], []);
  assert.equal(lastDueDate(debts, today), "2027-04-10");
  const p = paidIn(debts, { extra: 0, keep: false });
  assert.deepEqual(p.months.map((m) => [m.month, m.paid]), [["2026-12", 0], ["2027-01", 1500], ["2027-02", 1500], ["2027-03", 1000], ["2027-04", 1000]]);
  assert.equal(p.end, "2027-04");
  assert.equal(p.ends.get("small"), "2027-02");
});

test("keeping the same total ends it sooner, and never takes more than is owed", () => {
  const p = paidIn(planDebts([big, small], []), { extra: 0, keep: true });
  assert.deepEqual(p.months.slice(1).map((m) => m.paid), [1500, 1500, 1500, 500]);
  const more = paidIn(planDebts([big, small], []), { extra: 500, keep: true });
  assert.deepEqual(more.months.slice(1).map((m) => [m.paid, m.cleared]), [[2000, ["small"]], [2000, []], [1000, ["big"]]]);
  assert.equal(more.end, "2027-03");
});

test("extra starts next month and goes to the first debt; every due is still met", () => {
  const p = paidIn(planDebts([big, small], []), { extra: 300, keep: false });
  assert.equal(p.months[0].paid, 0);
  let paid = 0;
  let due = 0;
  for (const m of p.months) {
    paid += m.paid;
    due += [big, small].flatMap((u) => u.installments).filter((i) => i.status !== "paid" && i.due_date.startsWith(m.month)).reduce((s, i) => s + i.amount_centavos, 0);
    assert.ok(paid >= Math.min(due, 5000), m.month);
  }
  assert.equal(paid, 5000);
});

test("late dues are paid this month and don't raise the total to keep paying", () => {
  const debts = planDebts([utang("late", [["2026-11-10", 9000], ["2027-01-10", 100], ["2027-02-10", 100]]), utang("x", [["2027-01-05", 50], ["2027-02-05", 50], ["2027-03-05", 50]])], []);
  const p = paidIn(debts, { extra: 0, keep: true });
  assert.deepEqual(p.months.map((m) => m.paid), [9000, 150, 150, 50]);
  assert.equal(lastDueDate(planDebts([utang("late", [["2026-11-10", 1]])], []), today), today);
});

test("a credit line with no minimum has no end until something extra is paid", () => {
  const debts = planDebts([small], [line(1000, 0)]);
  assert.equal(lastDueDate(debts, today), null);
  assert.equal(paidIn(debts, { extra: 0, keep: false }).end, null);
  assert.equal(paidIn(debts, { extra: 500, keep: false }).end, "2027-02");
  assert.equal(paidIn(debts, { extra: 0, keep: true }).end, "2027-04");
  assert.equal(lastDueDate(planDebts([], [line(100_000_000, 1)]), today), null);
});

test("months between two months", () => {
  assert.equal(monthsBetween("2026-11", "2027-02"), 3);
  assert.equal(monthsBetween("2027-02", "2027-02"), 0);
});
