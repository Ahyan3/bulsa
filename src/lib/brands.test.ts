import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { BRANDS, brandFor, initials, WALLET_CHOICES } from "./brands.ts";
import { DEFAULT_LENDERS } from "./types.ts";

const slug = (name: string) => brandFor(name)?.slug ?? null;

test("every usual lender and wallet gets its own brand", () => {
  assert.deepEqual(
    DEFAULT_LENDERS.map((l) => slug(l.name)),
    ["tiktok", "tiktok", "shopee", "gcash", "gcash", "gcash", "maya", "maya", "juanhand", "billease", "mrcash"],
  );
  assert.deepEqual(WALLET_CHOICES.filter((w) => w.usual).map((w) => slug(w.name)), ["gotyme", "maribank", "gcash", "rcbc", null]);
});

test("typed variations still match, lookalikes don't", () => {
  assert.equal(slug("g-cash main"), "gcash");
  assert.equal(slug("GLoan Dec"), "gcash");
  assert.equal(slug("PayMaya"), "maya");
  assert.equal(slug("SPayLater"), "shopee");
  assert.equal(slug("TikTok Loan"), "tiktok");
  assert.equal(slug("TikTokPayLater"), "tiktok");
  assert.equal(slug("SeaBank"), "maribank");
  assert.equal(slug("Mr.Cash"), "mrcash");
  assert.equal(slug("Cash"), null);
  assert.equal(slug("Mayabang fund"), null);
  assert.equal(slug("Catalan"), null);
  assert.equal(slug("Claude Pro"), "claude");
  assert.equal(slug("ADV160"), "honda");
  assert.equal(slug("Advance 160"), null);
});

test("every brand has a logo file and every file has a brand", () => {
  const dir = new URL("../../public/brands/", import.meta.url);
  for (const b of BRANDS) assert.ok(existsSync(new URL(`${b.slug}.png`, dir)), b.slug);
  assert.equal(readdirSync(dir).filter((f) => f.endsWith(".png")).length, BRANDS.length);
});

test("initials", () => {
  assert.equal(initials("Home Credit"), "HC");
  assert.equal(initials("Salmon"), "SA");
  assert.equal(initials("₱"), "?");
});
