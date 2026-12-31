import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { EXPORT_TABLES } from "./export.ts";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const list = (path: string) => readdirSync(new URL(`../../${path}`, import.meta.url), { recursive: true }).map(String);
const sw = read("public/sw.js");
const pages = list("src/app/(app)").filter((f) => f.endsWith("page.tsx"));

test("the offline copies keep their names, so an update doesn't lose what is saved on the phone", () => {
  assert.match(sw, /const PAGES = "bulsa-pages";/);
  assert.match(sw, /const FILES = "bulsa-files";/);
});

test("every screen is saved for offline use", () => {
  const main: string[] = JSON.parse(/const MAIN = (\[.*?\]);/.exec(sw)![1]);
  const page = new RegExp(/const PAGE = \/(.*)\/;/.exec(sw)![1]);
  assert.ok(pages.length >= 8);
  for (const f of pages) {
    const path = `/${f.replaceAll("\\", "/").replace(/\/?page\.tsx$/, "")}`;
    if (path.includes("[")) assert.match(path.replace(/\[.*?\]/, "1b2c-3d"), page, `${path} is missing from PAGE in sw.js`);
    else assert.ok(main.includes(path) && page.test(path), `${path} is missing from MAIN or PAGE in sw.js`);
    assert.match(read(`src/app/(app)/${f}`), /<LoadedAt /, `${path} needs <LoadedAt>, or it is never saved`);
  }
});

test("every table is in the download", () => {
  const sql = list("supabase/migrations").map((f) => read(`supabase/migrations/${f}`)).join("\n");
  const tables = [...sql.matchAll(/create table (?:if not exists )?public\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(new Set(tables.filter((t) => t !== "saved_requests")), new Set(EXPORT_TABLES));
});

test("the import script knows the same tables, in the same order", () => {
  const list = /v_tables constant text\[\] := array\[([^\]]+)\]/.exec(read("supabase/migrations/20261224010000_import_data.sql"))![1];
  assert.deepEqual([...list.matchAll(/'(\w+)'/g)].map((m) => m[1]), [...EXPORT_TABLES]);
  const mailed = /v_tables constant text\[\] := array\[([^\]]+)\]/.exec(read("supabase/migrations/20261230100000_weekly_backup.sql"))![1];
  assert.equal(mailed, list, "the emailed backup");
});

test("old addresses open Payments, online and offline", () => {
  const config = read("next.config.ts");
  const moved = [.../const MOVED = \{(.*)\};/.exec(sw)![1].matchAll(/"(\/\w+)": "([^"]+)"/g)];
  assert.deepEqual(moved.map((m) => m[1]), ["/utang", "/bills"]);
  for (const [, from, to] of moved) assert.ok(config.includes(`source: "${from}", destination: "${to}", permanent: false`), from);
});
