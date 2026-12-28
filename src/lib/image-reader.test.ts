import { test } from "node:test";
import assert from "node:assert/strict";
import { firstToRead, IMAGE_MODELS, imageModels, ReadFailed, readFailedText } from "./image-reader.ts";

const fail = (name: string, statusCode?: number) => Object.assign(new Error(name), { name, statusCode });

test("the setting replaces the built-in models", () => {
  assert.deepEqual(imageModels(undefined), IMAGE_MODELS);
  assert.deepEqual(imageModels(" "), IMAGE_MODELS);
  assert.deepEqual(imageModels("a/one, b/two"), ["a/one", "b/two"]);
});

test("the next model is tried only when one fails", async (t) => {
  t.mock.method(console, "error", () => {});
  const tried: string[] = [];
  const read = async (m: string) => {
    tried.push(m);
    if (m === "a") throw fail("GatewayRateLimitError", 429);
    return m;
  };
  assert.equal(await firstToRead(["a", "b", "c"], read), "b");
  assert.deepEqual(tried, ["a", "b"]);
  await assert.rejects(firstToRead(["a"], read), (e) => e instanceof ReadFailed && e.causes.length === 1);
});

test("the image is blamed only when a model looked at it", () => {
  // What the gateway sent when the model wasn't on the free tier, and when the card wasn't verified.
  for (const e of [fail("GatewayInternalServerError", 403), fail("GatewayAuthenticationError", 401), fail("GatewayError", 402), fail("TimeoutError"), null]) {
    const r = readFailedText([e]);
    assert.match(r.error, /isn't available/);
    assert.equal(r.status, 503);
  }
  assert.match(readFailedText([fail("GatewayInternalServerError", 500), fail("GatewayRateLimitError", 429)]).error, /busy/);
  assert.match(readFailedText([fail("GatewayRateLimitError", 429), fail("AI_NoObjectGeneratedError")]).error, /clearer screenshot/);
});
