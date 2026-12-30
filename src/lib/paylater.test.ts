import assert from "node:assert/strict";
import { test } from "node:test";
import { firstLaterDue, isPayLater, monthEnd, payLaterOptions } from "./paylater.ts";

const none = { balance: 0, buffer: 0, salary: 0, change: null, allowances: [] };

test("only the pay-later lenders are offered", () => {
  for (const n of ["SPayLater", "S PayLater", "Shopee PayLater", "TikTok Shop PayLater", "Tiktok Paylater"]) assert.ok(isPayLater(n), n);
  for (const n of ["TikTokLoan", "ShopeePay", "BillEase", "LazPayLater", "GCash GGives"]) assert.ok(!isPayLater(n), n);
});

test("first due date skips a bill that is already out", () => {
  assert.equal(firstLaterDue("2026-12-23", 10), "2027-01-10");
  assert.equal(firstLaterDue("2026-12-05", 10), "2027-01-10");
  assert.equal(firstLaterDue("2027-01-02", 10), "2027-02-10");
  assert.equal(firstLaterDue("2027-01-02", 16), "2027-01-16");
  assert.equal(firstLaterDue("2027-01-31", 31), "2027-02-28");
});

test("a bill's date can move inside its month", () => {
  assert.equal(monthEnd("2027-02-15"), "2027-02-28");
  assert.equal(monthEnd("2026-12-31"), "2026-12-31");
});

test("a lender with nothing owed yet is first due a month later", () => {
  assert.equal(firstLaterDue("2026-12-23", null), "2027-01-23");
  assert.equal(firstLaterDue("2027-01-31", null), "2027-02-28");
});

test("any one lender can be asked for", () => {
  const lenders = ["GLoan", "SPayLater"].map((name) => ({ id: name, name, kind: "cash_loan", credit_limit_centavos: null }));
  const p = payLaterOptions({ lenders, utangs: [], lines: [], outlook: { ...none, dues: [], bills: [] }, cap: 0, today: "2026-12-23", lenderId: "GLoan" });
  assert.deepEqual(p.lenders, [{ id: "GLoan", name: "GLoan", available: null, dueDay: null, bills: {} }]);
});

test("credit left, due day and month totals", () => {
  const lender = (id: string, name: string, limit: number | null) => ({ id, name, kind: "bnpl", credit_limit_centavos: limit });
  const p = payLaterOptions({
    lenders: [lender("s", "SPayLater", 778100), lender("t", "TikTok Shop PayLater", null), lender("b", "BillEase", 100000)],
    utangs: [{ lender_id: "s", installments: [{ amount_centavos: 12700, status: "paid", due_date: "2027-01-12" }, { amount_centavos: 12700, status: "upcoming", due_date: "2027-02-12" }] }],
    lines: [],
    outlook: { ...none, dues: [{ due_date: "2027-02-12", amount_centavos: 12700 }], bills: [{ id: "m", name: "ADV160", amount_centavos: 800000, interval_months: 1, due_day: 19, next_due_date: "2027-01-19", payments_total: 3, payments_made: 1 }] },
    cap: 480000,
    today: "2026-12-23",
  });
  assert.deepEqual(p.lenders, [
    { id: "s", name: "SPayLater", available: 765400, dueDay: 12, bills: { "2027-02": 12700 } },
    { id: "t", name: "TikTok Shop PayLater", available: null, dueDay: 16, bills: {} },
  ]);
  assert.deepEqual(p.months, { "2027-01": 800000, "2027-02": 812700 });
});
