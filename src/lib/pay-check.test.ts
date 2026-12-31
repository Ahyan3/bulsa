import { test } from "node:test";
import assert from "node:assert/strict";
import { dayOf, fitting, isOff, openProblems, payProblems, type Schedule } from "./pay-check.ts";

const a = (id: string, days: number[], next_date: string, name = "Salary", more: Partial<Schedule> = {}): Schedule => ({
  id, name, schedule_days: days, next_date, wallet_id: "w", amount_centavos: 800000, next_amount_centavos: 730000, auto_amount: false, ...more,
});
const twice = (list: Schedule[]) => {
  const p = payProblems(list).find((x) => x.kind === "twice");
  return p?.kind === "twice" ? p : null;
};

test("a date that fits its days, with short months", () => {
  assert.equal(isOff("2027-02-28", [15, 30]), false);
  assert.equal(isOff("2027-02-28", [31]), false);
  assert.equal(isOff("2027-01-30", [31]), true);
  assert.equal(isOff("2026-12-31", [30]), true);
  assert.equal(isOff("2027-01-15", [15]), false);
});

test("the day a date repeats on, and the closest one that fits", () => {
  assert.deepEqual([dayOf("2026-12-31"), dayOf("2027-02-28"), dayOf("2028-02-28"), dayOf("2027-01-15")], [31, 31, 28, 15]);
  assert.equal(fitting("2026-12-31", [15]), "2027-01-15");
  assert.equal(fitting("2027-01-15", [15]), "2027-01-15");
});

test("three schedules on day 15, two with a date at the end of the month", () => {
  const list = [a("1", [15], "2026-12-31"), a("2", [15], "2027-01-15"), a("3", [15], "2027-01-31", "Allowance")];
  const found = payProblems(list).filter((p) => p.kind !== "twice");
  assert.deepEqual(found.map((p) => p.kind), ["off", "off"]);
  assert.deepEqual(found[0], { kind: "off", id: "1", name: "Salary", days: [15], next_date: "2026-12-31", day: 31, move: "2027-01-15", then: "2027-01-15" });
  // Both moved to day 31: now they are on the same day.
  const fixed = payProblems([a("1", [31], "2026-12-31"), list[1], a("3", [31], "2027-01-31", "Allowance")]).filter((p) => p.kind !== "twice");
  assert.deepEqual(fixed, [{ kind: "same", key: "31:1,3", ids: ["1", "3"], names: ["Salary", "Allowance"], day: 31 }]);
});

test("nothing to say about good schedules", () => {
  assert.deepEqual(payProblems([]), []);
  assert.deepEqual(payProblems([a("1", [31], "2026-12-31"), a("2", [15], "2027-01-15", "Allowance")]), []);
  assert.deepEqual(payProblems([a("1", [15, 30], "2026-12-30")]), []);
});

test("three schedules for one pay twice a month: combine them, and nothing else to fix", () => {
  const list = [a("1", [15], "2026-12-31"), a("2", [15], "2027-01-15"), a("3", [15], "2027-01-31", "Allowance")];
  const p = twice(list)!;
  assert.deepEqual([p.ids, p.dates[0], p.days, p.next_date, p.name, p.wrong], [["1", "2", "3"], "2026-12-31", [15, 31], "2026-12-31", "Salary", true]);
  const all = payProblems(list);
  assert.deepEqual(openProblems(all, []).map((x) => x.kind), ["twice"]);
  // Marked as different pays: the dates still have to be fixed one by one.
  assert.deepEqual(openProblems(all, [p.key]).map((x) => x.kind), ["off", "off"]);
});

test("combining after Received or a one-tap fix never brings a payday back", () => {
  // Dec 31 received, or Dec 31 set to every 31 and then received.
  for (const days of [[15], [31]]) {
    const p = twice([a("1", days, days[0] === 15 ? "2027-01-15" : "2027-01-31"), a("2", [15], "2027-01-15"), a("3", [15], "2027-01-31", "Allowance")])!;
    assert.deepEqual([p.days, p.next_date], [[15, 31], "2027-01-15"]);
  }
  // Jan 15 is in already, but Dec 31 isn't: one schedule would ask for Jan 15 again.
  assert.equal(twice([a("1", [31], "2026-12-31"), a("2", [15], "2027-02-15")]), null);
  // Short months: Jan 31 and Feb 15 are in, Feb 28 is next.
  const feb = twice([a("1", [15], "2027-03-15"), a("2", [15], "2027-02-28")])!;
  assert.deepEqual([feb.days, feb.next_date], [[15, 31], "2027-02-28"]);
});

test("not one pay: another wallet or amount, days close together, or two names on good days", () => {
  const first = a("1", [15], "2026-12-31");
  assert.equal(twice([first, a("2", [15], "2027-01-15", "Salary", { wallet_id: "x" })]), null);
  assert.equal(twice([first, a("2", [15], "2027-01-15", "Salary", { next_amount_centavos: 700000 })]), null);
  assert.equal(twice([a("1", [28], "2027-01-28"), a("2", [31], "2027-01-31")]), null);
  assert.equal(twice([a("1", [15], "2027-01-15"), a("2", [31], "2027-01-31", "Allowance")]), null);
  // Same name on good days: offered, but nothing is wrong.
  assert.equal(twice([a("1", [15], "2027-01-15"), a("2", [31], "2027-01-31")])!.wrong, false);
  // The amounts differ only because the change already started for one of them.
  assert.ok(twice([a("1", [15], "2027-02-15", "Salary", { amount_centavos: 730000 }), a("2", [31], "2027-01-31")]));
});
