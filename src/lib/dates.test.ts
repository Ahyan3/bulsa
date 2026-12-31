import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, daysBetween, manilaToday, nextPayday, relativeDue, daysText, paydayChoices } from "./dates.ts";

test("addDays crosses months and years", () => {
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});

test("daysBetween and relativeDue", () => {
  assert.equal(daysBetween("2026-12-10", "2026-12-15"), 5);
  assert.equal(relativeDue("2026-12-10", "2026-12-10"), "today");
  assert.equal(relativeDue("2026-12-11", "2026-12-10"), "tomorrow");
  assert.equal(relativeDue("2026-12-08", "2026-12-10"), "2 days late");
  assert.equal(relativeDue("2026-12-20", "2026-12-10"), "in 10 days");
});

test("manilaToday is a plain date", () => {
  assert.match(manilaToday(), /^\d{4}-\d{2}-\d{2}$/);
});

test("nextPayday is the first schedule day after a date", () => {
  assert.equal(nextPayday("2026-12-14", [15, 30]), "2026-12-15");
  assert.equal(nextPayday("2026-12-15", [30, 15]), "2026-12-30");
  assert.equal(nextPayday("2026-12-30", [15, 30]), "2027-01-15");
  assert.equal(nextPayday("2027-02-15", [15, 30]), "2027-02-28");
  assert.equal(nextPayday("2027-01-31", [31]), "2027-02-28");
});

test("pay days in words, and the dates to pick from", () => {
  assert.deepEqual([[15, 31], [1], [2, 13, 23], [30]].map(daysText), ["15th and last day", "1st", "2nd, 13th and 23rd", "30th"]);
  // Dec 31 is today. Dec 15 may not be logged yet.
  assert.deepEqual(paydayChoices([15, 31], "2026-12-31"), ["2026-12-15", "2026-12-31", "2027-01-15", "2027-01-31", "2027-02-15", "2027-02-28"]);
  assert.equal(paydayChoices([15, 31], "2026-12-31", "2026-10-15")[0], "2026-10-15");
  assert.equal(paydayChoices([15], "2026-12-31", "2027-06-15").at(-1), "2027-06-15");
  assert.ok(paydayChoices([15], "2027-01-15").includes("2027-01-15"));
});
