import { test } from "node:test";
import assert from "node:assert/strict";
import type { ActivityRow } from "./activity.ts";
import { matches, searchWords } from "./search.ts";

const row = (o: Partial<ActivityRow>) =>
  ({ id: "1", type: "expense", amount_centavos: 15075, category: "Food", note: "Jollibee with José", occurred_on: "2026-12-20", installment: null, credit_line: null, bill: null, purchase: null, ...o }) as ActivityRow;
const finds = (q: string, o: Partial<ActivityRow> = {}, text = "Food GCash · Jollibee with José") => matches(row(o), text, searchWords(q));

test("every word has to be there, in any case, order or accent", () => {
  assert.ok(finds("jolli"));
  assert.ok(finds("GCASH food"));
  assert.ok(finds("jose"));
  assert.ok(!finds("jollibee grab"));
  assert.ok(!finds("(") && !finds("*"));
});

test("a number is an amount in pesos", () => {
  assert.ok(finds("150") && finds("₱150.75") && finds("150.7"));
  assert.ok(!finds("15") && !finds("150.8"));
  assert.ok(!finds("150", { amount_centavos: 150000 }));
  for (const q of ["1500", "1,500", "₱1,500.00"]) assert.ok(finds(q, { amount_centavos: 150000 }), q);
  assert.ok(finds("1234567.50", { amount_centavos: 123456750 }));
  assert.ok(finds("0.50", { amount_centavos: 50 }));
});

test("dates, and numbers inside notes", () => {
  assert.ok(finds("dec 20") && finds("December 20, 2026") && finds("2026-12-20"));
  assert.ok(!finds("dec 2") && !finds("nov"));
  assert.ok(finds("16", { note: "iPhone 16" }));
});

test("the lender and the kind of entry count too", () => {
  const paid = { type: "payment" as const, category: "utang", note: null, installment: { seq: 1, utang: { title: "Shoes", lender: { name: "BillEase" } } } };
  assert.ok(finds("billease utang", paid, "Shoes GCash · Utang payment"));
  assert.ok(finds("transfer", { type: "transfer" }, "GCash → Maya"));
});

test("only spaces or signs look for nothing", () => {
  assert.deepEqual(searchWords(" ₱ , "), []);
});
