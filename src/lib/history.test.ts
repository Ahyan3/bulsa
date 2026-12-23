import assert from "node:assert/strict";
import test from "node:test";
import { balanceHistory, flowDelta, moneyMoved, periodsFor, type Flow } from "./history.ts";

const flow = (type: Flow["type"], amount: number, on: string, from: string | null = "a", to: string | null = null): Flow => ({
  type, amount_centavos: amount, occurred_on: on, wallet_id: from, to_wallet_id: to,
});
const flows = [
  flow("income", 500000, "2026-12-15"),
  flow("expense", 15050, "2026-12-16"),
  flow("transfer", 100000, "2026-12-16", "a", "b"),
  flow("payment", 20000, "2026-12-18", "b"),
  flow("payment", 99900, "2026-12-18", null), // a bill not paid from a wallet
];

test("one entry's effect depends on which wallets are looked at", () => {
  const t = flow("transfer", 100000, "2026-12-16", "a", "b");
  assert.equal(flowDelta(t, new Set(["a"])), -100000);
  assert.equal(flowDelta(t, new Set(["b"])), 100000);
  assert.equal(flowDelta(t, new Set(["a", "b"])), 0);
});

test("history ends at today's balance and undoes each day before it", () => {
  assert.deepEqual(balanceHistory(464950, flows, new Set(["a", "b"]), "2026-12-14", "2026-12-18").map((p) => p.centavos), [
    0, 500000, 484950, 484950, 464950,
  ]);
  assert.deepEqual(balanceHistory(384950, flows, new Set(["a"]), "2026-12-15", "2026-12-17").map((p) => p.centavos), [500000, 384950, 384950]);
});

test("an entry dated ahead of today counts as today", () => {
  const h = balanceHistory(900, [flow("expense", 100, "2026-12-20")], new Set(["a"]), "2026-12-17", "2026-12-18");
  assert.deepEqual(h, [{ date: "2026-12-17", centavos: 1000 }, { date: "2026-12-18", centavos: 900 }]);
});

test("money in and out skips moves between the same wallets", () => {
  assert.deepEqual(moneyMoved(flows, new Set(["a", "b"]), "2026-12-01"), { in: 500000, out: 35050 });
  assert.deepEqual(moneyMoved(flows, new Set(["b"]), "2026-12-01"), { in: 100000, out: 20000 });
  assert.deepEqual(moneyMoved(flows, new Set(["a", "b"]), "2026-12-18"), { in: 0, out: 20000 });
});

test("longer periods appear once there is history for them", () => {
  assert.deepEqual(periodsFor(2), [7]);
  assert.deepEqual(periodsFor(8), [7, 30]);
  assert.deepEqual(periodsFor(31), [7, 30, 90]);
});
