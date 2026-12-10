import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, daysBetween, manilaToday, relativeDue } from "./dates.ts";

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
