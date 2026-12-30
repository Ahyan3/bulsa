import { test } from "node:test";
import assert from "node:assert/strict";
import { backupEmail } from "./backup.ts";
import { EXPORT_TABLES, readBackup } from "./export.ts";

const id = "11111111-1111-4111-8111-111111111111";
const tables = {
  ...Object.fromEntries(EXPORT_TABLES.map((t) => [t, [] as unknown[]])),
  wallets: [{ id, user_id: id, name: "GCash", balance_centavos: 123450, archived: false }],
  transactions: [{ id, user_id: id, wallet_id: id, amount_centavos: 5000, occurred_on: "2026-12-29" }],
};

test("the attached file can be imported, and the email says what is in it", () => {
  const m = backupEmail(tables, "2026-12-31");
  assert.equal(m.attachments[0].filename, "bulsa-2026-12-31.json");
  const read = readBackup(m.attachments[0].content);
  assert.ok("backup" in read);
  assert.deepEqual(read.backup, { exported_on: "2026-12-31", tables });
  assert.match(m.text, /In wallets: ₱1,234\.50\n/);
  assert.match(m.html, /₱1,234\.50/);
  assert.match(m.html, /profile"/);
});

test("a copy with a hole in it is never sent", () => {
  assert.throws(() => backupEmail({ ...tables, wallets: undefined }, "2026-12-31"), /damaged/);
  assert.throws(() => backupEmail({ ...tables, wallets: [] }, "2026-12-31"), /damaged/);
});
