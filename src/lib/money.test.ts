import { test } from "node:test";
import assert from "node:assert/strict";
import { byBalance, centavosToInput, formatPeso, parsePeso, shortPeso } from "./money.ts";

test("formatPeso", () => {
  assert.equal(formatPeso(123450), "₱1,234.50");
  assert.equal(formatPeso(5), "₱0.05");
  assert.equal(formatPeso(0), "₱0.00");
  assert.equal(formatPeso(-100000099), "-₱1,000,000.99");
});

test("parsePeso reads text without float error", () => {
  assert.equal(parsePeso("1,234.50"), 123450);
  assert.equal(parsePeso("₱ 1234.5"), 123450);
  assert.equal(parsePeso("0.1"), 10);
  assert.equal(parsePeso("0.29"), 29);
  assert.equal(parsePeso("19.99"), 1999);
  assert.equal(parsePeso("-50"), -5000);
  assert.equal(parsePeso("12."), 1200);
  assert.equal(parsePeso("1.234"), null);
  assert.equal(parsePeso("abc"), null);
  assert.equal(parsePeso(""), null);
});

test("centavosToInput round-trips", () => {
  for (const c of [0, 1, 99, 100, 123450, -5000]) assert.equal(parsePeso(centavosToInput(c)), c);
});

test("shortPeso fits a chart label", () => {
  assert.equal(shortPeso(85000), "₱850");
  assert.equal(shortPeso(-985000), "-₱9,850");
  assert.equal(shortPeso(1584000), "₱15.8k");
  assert.equal(shortPeso(150000000), "₱1.5M");
});

test("byBalance goes from highest to lowest, ties in order, and leaves the list alone", () => {
  const w = [["a", 0], ["b", 500], ["c", -100], ["d", 500]].map(([id, b]) => ({ id, balance_centavos: b as number }));
  assert.equal(byBalance(w).map((x) => x.id).join(""), "bdac");
  assert.equal(w[0].id, "a");
});
