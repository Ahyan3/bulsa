import { test } from "node:test";
import assert from "node:assert/strict";
import { EXPORT_TABLES, readBackup, rowsFor, summarize, type Tables } from "./export.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const me = id(900);

function sample() {
  const tables = Object.fromEntries(EXPORT_TABLES.map((t) => [t, []])) as unknown as Tables;
  tables.wallets = [
    { id: id(1), user_id: me, name: "GCash", balance_centavos: 5000, archived: false },
    { id: id(2), user_id: me, name: "Old", balance_centavos: 700, archived: true },
  ];
  tables.bills = [{ id: id(3), user_id: me, name: "Rent", amount_centavos: 100 }];
  tables.transactions = [{ id: id(4), user_id: me, wallet_id: id(1), bill_id: id(3), amount_centavos: 100, occurred_on: "2026-12-20" }];
  return { app: "Bulsa", exported_on: "2026-12-23", amounts: "PHP centavos", tables };
}
const read = (file: unknown) => readBackup(JSON.stringify(file, null, 2));
const errorOf = (file: unknown) => (read(file) as { error: string }).error;

test("a downloaded file is read back, with totals to compare", () => {
  const r = read(sample());
  assert.ok("backup" in r);
  assert.deepEqual(summarize(r.backup.tables), { wallets: 2, balance: 5000, utangs: 0, bills: 1, transactions: 1, latest: "2026-12-20" });
});

test("anything else is refused before a row is touched", () => {
  assert.match((readBackup("hello") as { error: string }).error, /isn't a Bulsa backup/);
  assert.match(errorOf([]), /isn't a Bulsa backup/);
  assert.match((readBackup(JSON.stringify(sample(), null, 2).slice(0, -40)) as { error: string }).error, /damaged/);
  const change = (f: (t: Tables) => void) => {
    const s = sample();
    f(s.tables);
    return errorOf(s);
  };
  assert.match(change((t) => delete (t as Partial<Tables>).bills), /damaged/);
  assert.match(change((t) => (t.bills = [])), /damaged/); // The payment points at a bill that is gone.
  assert.match(change((t) => (t.wallets[1].id = id(1))), /damaged/);
  assert.match(change((t) => (t.wallets[0].balance_centavos = 50.5)), /damaged/);
  assert.match(change((t) => ((t as Record<string, unknown>).goals = [])), /newer version/);
  assert.match(change((t) => Object.keys(t).forEach((k) => (t[k as keyof Tables] = []))), /empty/);
});

test("ids stay in the same account, and change together in another one", () => {
  const r = read(sample());
  assert.ok("backup" in r);
  assert.equal(rowsFor(r.backup, me), r.backup.tables);
  let n = 100;
  const moved = rowsFor(r.backup, id(901), () => id(n++));
  assert.equal(moved.transactions[0].wallet_id, moved.wallets[0].id);
  assert.equal(moved.transactions[0].bill_id, moved.bills[0].id);
  assert.notEqual(moved.wallets[0].id, id(1));
  assert.equal(moved.wallets[0].user_id, id(901));
});
