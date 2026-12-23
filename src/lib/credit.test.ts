import { test } from "node:test";
import assert from "node:assert/strict";
import { availableCredit, paidBack } from "./credit.ts";

test("available credit per lender and totals", () => {
  const r = availableCredit(
    [
      { id: "a", name: "BillEase", kind: "bnpl", credit_limit_centavos: 1000000 },
      { id: "b", name: "GCredit", kind: "credit_line", credit_limit_centavos: null },
      { id: "c", name: "JuanHand", kind: "cash_loan", credit_limit_centavos: null },
    ],
    [{ lender_id: "a", installments: [{ amount_centavos: 300000, status: "upcoming" }, { amount_centavos: 300000, status: "paid" }] }],
    [{ lender_id: "b", limit_centavos: 500000, balance_centavos: 600000 }],
  );
  assert.deepEqual(r.rows.map((x) => x.available), [700000, 0, null]);
  assert.equal(r.tracked, 2);
  assert.equal(r.available, 700000);
});

test("paid back counts finished utang and never rounds up to 100%", () => {
  const utangs = [
    { installments: [{ amount_centavos: 100000, status: "paid" }] },
    { installments: [{ amount_centavos: 99900, status: "paid" }, { amount_centavos: 100, status: "upcoming" }] },
  ];
  assert.deepEqual(paidBack(utangs), { total: 200000, paid: 199900, percent: 99 });
  assert.deepEqual(paidBack([]), { total: 0, paid: 0, percent: 0 });
});
