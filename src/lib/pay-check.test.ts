import { test } from "node:test";
import assert from "node:assert/strict";
import { dayOf, fitting, isOff, payProblems } from "./pay-check.ts";

const a = (id: string, days: number[], next_date: string, name = "Salary") => ({ id, name, schedule_days: days, next_date });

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
  const found = payProblems(list);
  assert.deepEqual(found.map((p) => p.kind), ["off", "off"]);
  assert.deepEqual(found[0], { kind: "off", id: "1", name: "Salary", days: [15], next_date: "2026-12-31", day: 31, move: "2027-01-15", then: "2027-01-15" });
  // Both moved to day 31: now they are on the same day.
  const fixed = payProblems([a("1", [31], "2026-12-31"), list[1], a("3", [31], "2027-01-31", "Allowance")]);
  assert.deepEqual(fixed, [{ kind: "same", key: "31:1,3", names: ["Salary", "Allowance"], day: 31 }]);
});

test("nothing to say about good schedules", () => {
  assert.deepEqual(payProblems([]), []);
  assert.deepEqual(payProblems([a("1", [31], "2026-12-31"), a("2", [15], "2027-01-15")]), []);
  assert.deepEqual(payProblems([a("1", [15, 30], "2026-12-30")]), []);
});
