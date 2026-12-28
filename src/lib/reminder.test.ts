import { test } from "node:test";
import assert from "node:assert/strict";
import { reminderEmail, type ReminderDue } from "./reminder.ts";

const TODAY = "2026-12-28";
const due = (date: string, centavos = 100000, name = "BillEase"): ReminderDue => ({ date, centavos, name });
const mail = (dues: ReminderDue[], first = false) => reminderEmail({ first, dues, bills: [] }, TODAY);

test("goes out 3 days before, on the day, the day after, then weekly", () => {
  const sent = { "2026-12-31": true, "2026-12-30": false, "2026-12-29": false, "2026-12-28": true, "2026-12-27": true, "2026-12-26": false, "2026-12-22": false, "2026-12-21": true, "2026-12-14": true };
  for (const [date, yes] of Object.entries(sent)) assert.equal(mail([due(date)]) != null, yes, date);
  assert.equal(mail([]), null);
  assert.equal(mail([due("2027-01-01")], true), null);
});

test("the first one goes out for anything close, and each lists everything close", () => {
  assert.ok(mail([due("2026-12-30")], true));
  const m = mail([due("2026-12-30", 5050, "Maya"), due("2026-12-28", 120000), due("2026-12-25", 7500, "GCredit")])!;
  assert.equal(m.subject, "₱1,200.00 due today, ₱75.00 late");
  assert.match(m.text, /Late\n- GCredit: ₱75\.00, Fri, Dec 25 \(3 days late\)\n\nDue today\n- BillEase: ₱1,200\.00.*\n\nComing up\n- Maya: ₱50\.50.*\(in 2 days\)\n\nTotal: ₱1,325\.50/);
});

test("a bill that missed two months counts twice", () => {
  const bill = { id: "b", name: "Rent", amount_centavos: 500000, interval_months: 1, due_day: 28, next_due_date: "2026-11-28", payments_total: null, payments_made: 0 };
  assert.equal(reminderEmail({ first: false, dues: [], bills: [bill] }, TODAY)!.subject, "₱5,000.00 due today, ₱5,000.00 late");
});

test("load that ran out 20 days ago is late once", () => {
  const load = { id: "l", name: "Load", amount_centavos: 9900, interval_months: 1, interval_days: 15, due_day: 7, next_due_date: "2026-12-07", payments_total: null, payments_made: 1 };
  assert.equal(reminderEmail({ first: false, dues: [], bills: [load] }, TODAY)!.subject, "₱99.00 late");
});

test("names can't add HTML", () => {
  const m = mail([due(TODAY, 100, `<img src=x onerror="a">`)])!;
  assert.ok(!m.html.includes("<img src=x"));
  assert.ok(m.html.includes("&#60;img src=x"));
});
