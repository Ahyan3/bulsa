import { test } from "node:test";
import assert from "node:assert/strict";
import { emailProblem, type EmailStatus } from "./email-status.ts";

const today = "2026-12-31";
const good: EmailStatus = { reminders: true, backup: true, ok_on: today, problem: null, reminder_failed: null, backup_failed: null };
const title = (s: Partial<EmailStatus>) => emailProblem({ ...good, ...s }, today)?.title ?? null;

test("quiet when emails work or are off", () => {
  assert.equal(title({}), null);
  assert.equal(title({ ok_on: "2026-12-30" }), null, "today's check comes at 9 AM");
  assert.equal(title({ reminders: false, backup: false, problem: "password", ok_on: "2026-12-01" }), null);
  assert.equal(emailProblem(null, today), null);
});

test("says when they stopped, and why", () => {
  assert.equal(title({ problem: "password", ok_on: "2026-12-30" }), "Email reminders and backups stopped");
  assert.match(emailProblem({ ...good, backup: false, problem: "password", ok_on: "2026-12-30" }, today)!.text, /app password\. The last time it worked was Wed, Dec 30\./);
  assert.equal(title({ problem: "mail", reminders: false }), "Email backups aren't going out");
  assert.equal(title({ ok_on: "2026-12-29", backup: false }), "Email reminders stopped");
});

test("one email that failed", () => {
  assert.equal(title({ backup_failed: "2026-12-20" }), "Your weekly backup wasn't sent");
  assert.equal(title({ reminder_failed: "2026-12-30" }), "A reminder email wasn't sent");
  assert.equal(title({ reminder_failed: "2026-12-20" }), null, "old news");
  assert.equal(title({ backup: false, backup_failed: "2026-12-30" }), null);
});
