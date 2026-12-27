import { test } from "node:test";
import assert from "node:assert/strict";
import { termsFor } from "./loan-terms.ts";
import { fromLoanRecord, impliedRate, ratesFromLoans, repayOnBalance, suggestLoans, type PastLoan, type SuggestLender } from "./suggest.ts";
import { DEFAULT_LENDERS } from "./types.ts";

const loan = (lender_id: string, principal: number, total: number, count: number, start = "2026-11-19"): PastLoan => ({
  lender_id,
  principal_centavos: principal,
  total_payable_centavos: total,
  installment_count: count,
  frequency: "monthly",
  start_date: start,
  first_due_date: "2026-12-19",
});
const lender = (name: string, available: number | null, extra: Partial<SuggestLender> = {}): SuggestLender => ({ id: name, name, kind: "cash_loan", available, ...extra });
const ask = (lenders: SuggestLender[], need: number, months = 3, purpose: "cash" | "shopee" | "tiktok" | "gcash" = "cash") =>
  suggestLoans({ lenders, need, months, purpose, dues: [{ due_date: "2027-01-10", amount_centavos: 100000 }], today: "2026-12-23" });

test("a rate taken from a loan gives that loan back", () => {
  for (const [p, t, n] of [[500000, 570990, 3], [700000, 1014300, 9], [350000, 444000, 3], [100000, 110000, 1]])
    assert.ok(Math.abs(repayOnBalance(p, impliedRate(p, t, n), n) - t) <= 1);
  assert.equal(impliedRate(1000, 1000, 3), 0);
});

test("own loans: the latest counts, and total equal to borrowed is not a free loan", () => {
  const rates = ratesFromLoans([loan("a", 100000, 130000, 3, "2026-11-01"), loan("a", 100000, 120000, 3, "2026-12-01"), loan("b", 140000, 140000, 1)]);
  assert.equal(rates.has("b"), false);
  assert.ok(Math.abs(repayOnBalance(100000, rates.get("a")!.monthly, 3) - 120000) <= 1);
});

test("every usual lender finds its own terms", () => {
  const cash = DEFAULT_LENDERS.filter((l) => termsFor(l.name)?.cash).map((l) => l.name);
  assert.deepEqual(cash, ["TikTokLoan", "GCash GLoan", "Maya Credit", "Maya Easy Credit", "JuanHand", "BillEase", "Mr. Cash"]);
  assert.deepEqual(["TikTok Shop PayLater", "SPayLater", "GCash GGives", "GCash GCredit"].map((n) => termsFor(n)?.shop), ["tiktok", "shopee", "gcash", "gcash"]);
});

test("cheapest worst case first, and the reasons others are left out", () => {
  const { options, skipped } = ask(
    [
      lender("JuanHand", 1000000, { known: { monthly: 12.9, from: "own" } }),
      lender("BillEase", 1000000, { known: { monthly: 6.94, from: "own" } }),
      lender("Mr. Cash", 100000),
      lender("GCash GLoan", null),
      lender("SPayLater", 1000000),
    ],
    300000,
  );
  assert.deepEqual(options.map((o) => o.name), ["BillEase", "JuanHand"]);
  assert.deepEqual(skipped.map((s) => [s.name, s.reason]), [["Mr. Cash", "limit"], ["GCash GLoan", "no-limit"], ["SPayLater", "shop"]]);
});

test("a fee taken upfront raises what must be borrowed", () => {
  // Getting ₱4,500 from Mr. Cash means borrowing ₱5,000 after its 10% fee.
  assert.equal(ask([lender("Mr. Cash", 499999)], 450000).skipped[0].reason, "limit");
  const [o] = ask([lender("Mr. Cash", 500000)], 450000).options;
  assert.equal(o.extra.low, 65000); // ₱500 fee + 3% of ₱5,000
  assert.equal(o.extra.high, repayOnBalance(450000, 12, 3) - 450000);
  assert.equal(o.capUsed, true);
});

test("unknown fees are bounded by the SEC cap only where it applies", () => {
  assert.ok(ask([lender("TikTokLoan", 2000000)], 500000, 3).options[0].extra.high);
  assert.equal(ask([lender("TikTokLoan", 2000000)], 500000, 6).options[0].extra.high, null);
  assert.equal(ask([lender("TikTokLoan", 2000000)], 1500000, 3).options[0].extra.high, null);
  assert.deepEqual(ask([lender("TikTok Shop PayLater", 2000000)], 50000, 3, "tiktok").options[0].extra, { low: null, high: null });
});

test("a lender with another term is shown after, and the heaviest month includes existing dues", () => {
  const { options } = ask([lender("Maya Credit", 200000), lender("TikTokLoan", 900000)], 100000, 3);
  assert.deepEqual(options.map((o) => [o.name, o.months, o.sameTerm]), [["TikTokLoan", 3, true], ["Maya Credit", 1, false]]);
  assert.deepEqual(options[1].extra, { low: 4060, high: 5070 });
  assert.deepEqual(options[1].peak, { month: "2027-01", total: 100000 + 105070 });
});

test("bills make months heavier but don't count toward the utang cap", () => {
  const run = (cap: number) =>
    suggestLoans({
      lenders: [lender("BillEase", 1000000, { known: { monthly: 0, from: "quote" } })],
      need: 300000,
      months: 3,
      purpose: "cash",
      dues: [{ due_date: "2027-01-10", amount_centavos: 100000 }],
      bills: [{ due_date: "2027-01-19", amount_centavos: 800000 }, { due_date: "2027-02-19", amount_centavos: 950000 }],
      cap,
      today: "2026-12-23",
    }).options[0];
  assert.deepEqual(run(200000).peak, { month: "2027-02", total: 1050000 });
  assert.equal(run(200000).overCap, null);
  assert.deepEqual(run(199999).overCap, { month: "2027-01", total: 200000 });
});

test("the fee of a loan inside monthly bills comes from the loan's own record", () => {
  const record = (amount: number, total: number, months: number, on: string) =>
    fromLoanRecord({ amount_centavos: amount, total_centavos: total, months, bought_on: on, first_due_date: "2027-01-27", utang: { lender_id: "tiktok" } });
  const rate = ratesFromLoans([record(550000, 708400, 6, "2026-12-27"), record(140000, 140000, 1, "2026-12-23")]).get("tiktok");
  assert.ok(Math.abs(repayOnBalance(550000, rate!.monthly, 6) - 708400) <= 1);
});
