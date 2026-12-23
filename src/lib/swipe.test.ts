import assert from "node:assert/strict";
import { test } from "node:test";
import { resist, swipeWay } from "./swipe.ts";

test("a swipe needs distance or a flick", () => {
  assert.equal(swipeWay(20, 0, 50), 0);
  assert.equal(swipeWay(60, 0, 50), 1);
  assert.equal(swipeWay(-60, 0, 50), -1);
  assert.equal(swipeWay(-20, -0.8, 50), -1);
  assert.equal(swipeWay(0, 0, 50), 0);
});

test("flicking back cancels a long drag", () => {
  assert.equal(swipeWay(90, -0.8, 50), 0);
});

test("a drag past the end moves slower", () => {
  assert.equal(resist(50, -72, 144), 50);
  assert.equal(resist(244, -72, 144), 159);
  assert.equal(resist(100, -72, 0), 15);
});
