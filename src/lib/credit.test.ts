import { test } from "node:test";
import assert from "node:assert/strict";
import { availableCredit } from "./credit.ts";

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
