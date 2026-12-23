import { test } from "node:test";
import assert from "node:assert/strict";
import { requestIds } from "./request-id.ts";

const form = (amount: string) => {
  const fd = new FormData();
  fd.set("amount", amount);
  return fd;
};

test("a retry keeps its id, anything else gets a new one", () => {
  let time = 0;
  const ids = requestIds(() => time);
  const first = ids.idFor(form("150"));
  assert.equal(ids.idFor(form("150")), first);
  const changed = ids.idFor(form("200"));
  assert.notEqual(changed, first);
  ids.done();
  const next = ids.idFor(form("200"));
  assert.notEqual(next, changed);
  time = 11 * 60_000;
  assert.notEqual(ids.idFor(form("200")), next);
});
