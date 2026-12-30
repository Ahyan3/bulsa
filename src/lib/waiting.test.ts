import { test } from "node:test";
import assert from "node:assert/strict";
import { isWaiting, readWaiting, toWaiting, withEntry, without, type Waiting } from "./waiting.ts";

const id = "0f0e0d0c-1111-4222-8333-444455556666";
const me = "11111111-1111-1111-1111-111111111111";
const wallets = [{ id: "22222222-2222-2222-2222-222222222222", name: "Cash" }];
const form = (over: Record<string, string> = {}) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ request_id: id, type: "expense", wallet_id: wallets[0].id, amount: "1,150.50", category: "Food", note: " lunch ", occurred_on: "", ...over })) fd.set(k, v);
  return fd;
};
const good = toWaiting(form(), me, wallets, "2026-12-31") as Waiting;

test("what was typed, with the amount in centavos and the phone's date", () => {
  assert.deepEqual(good, { id, account: me, type: "expense", wallet_id: wallets[0].id, wallet: "Cash", amount: 115050, category: "Food", note: "lunch", on: "2026-12-31" });
  assert.equal((toWaiting(form({ occurred_on: "2026-12-30", type: "income" }), me, wallets, "2026-12-31") as Waiting).on, "2026-12-30");
});

test("refuses what couldn't be saved later", () => {
  for (const fd of [form({ amount: "0" }), form({ amount: "abc" }), form({ wallet_id: "later:x" }), form({ request_id: "" }), form({ occurred_on: "soon" })])
    assert.ok("error" in toWaiting(fd, me, wallets, "2026-12-31"));
  assert.ok("error" in toWaiting(form(), null, wallets, "2026-12-31"), "nobody signed in");
});

test("the list survives anything odd in it", () => {
  const list = withEntry([], good);
  assert.deepEqual(readWaiting(JSON.stringify(list)), list);
  assert.deepEqual(readWaiting(JSON.stringify([...list, { id: "x" }, null])), list);
  for (const bad of [null, "", "{", "{}", "3"]) assert.deepEqual(readWaiting(bad), []);
  assert.equal(withEntry(list, { ...good, amount: 1 }).length, 1, "same id, same entry");
  assert.deepEqual(without(list, id), []);
  assert.ok(!isWaiting({ ...good, amount: 1.5 }) && !isWaiting({ ...good, amount: -5 }));
});
