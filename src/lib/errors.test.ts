import { test } from "node:test";
import assert from "node:assert/strict";
import { dbErrorText, FormError, must, passwordErrorText } from "./errors.ts";

test("our own SQL messages are shown as sentences", () => {
  assert.equal(dbErrorText({ code: "P0001", message: "amount is more than the balance owed" }), "Amount is more than the balance owed.");
});

test("raw database text never reaches the page", () => {
  const raw = 'duplicate key value violates unique constraint "lenders_user_id_name_key"';
  assert.equal(dbErrorText({ code: "23505", message: raw }), "You already have one with that name.");
  assert.doesNotMatch(dbErrorText({ code: "XX000", message: "relation public.x broke" }), /relation/);
  assert.match(dbErrorText({ code: "", message: "TypeError: fetch failed" }), /connection/);
  assert.match(dbErrorText({ code: "PGRST303", message: "JWT expired" }), /signed out/);
  assert.match(passwordErrorText({ code: "same_password" }), /already your password/);
});

test("a missing database update isn't blamed on what was typed", () => {
  assert.match(dbErrorText({ code: "PGRST202", message: "Could not find the function public.x" }), /newest setup script/);
});

test("a failed read throws instead of looking empty", () => {
  assert.deepEqual(must({ data: [1], error: null }), [1]);
  assert.throws(() => must({ data: null, error: { code: "", message: "fetch failed" } }), FormError);
});
