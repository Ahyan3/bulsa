// Keeps a read-only copy of the main screens, so Bulsa opens without internet.
// Online, every screen still comes from the network. Copies are only a fallback, and each one is marked
// data-offline="saved" so the page says when its numbers are from.
const PAGES = "bulsa-pages-v2";
const FILES = "bulsa-files-v2";
const MAIN = ["/", "/wallets", "/utang", "/bills", "/activity", "/allowance", "/profile"];
const PAGE = /^\/(?:utang(?:\/[\w-]+)?|bills|wallets|activity|allowance|profile)?$/;
const FRESH_MS = 5 * 60 * 1000;
const SLOW_MS = 8000;

let epoch = 0; // Goes up when copies are cleared, so a save that is still running can't put them back.
let saving = null;
let again = false;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("bulsa-") && name !== PAGES && name !== FILES) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (e) => {
  if (e.data?.type === "save") e.waitUntil(save(Boolean(e.data.force)));
  if (e.data?.type === "clear") e.waitUntil(clear());
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || url.searchParams.has("ping")) return;
  // Signing out, or in as someone else: the copies are no longer theirs to see.
  if (url.pathname.startsWith("/auth/")) return e.waitUntil(clear());
  if (e.request.method !== "GET") return;
  if (e.request.mode === "navigate") {
    if (PAGE.test(url.pathname) && !url.search) e.respondWith(openPage(e.request, url.pathname));
  } else if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(savedFile(url.pathname).then((hit) => hit ?? fetch(e.request)));
  } else if (/\.(?:png|svg|ico)$/.test(url.pathname)) {
    e.respondWith(fetch(e.request).catch(async () => (await savedFile(url.pathname)) ?? Response.error()));
  }
});

const savedFile = async (path) => (await caches.open(FILES)).match(path, { ignoreSearch: true });
const savedPage = async (path) => (await caches.open(PAGES)).match(path);

async function openPage(request, path) {
  const network = fetch(request);
  try {
    // A phone can show signal while nothing gets through. Don't wait forever when there is a copy.
    const first = await Promise.race([network, new Promise((r) => setTimeout(r, SLOW_MS))]);
    if (first && first.status < 500) return first;
    const copy = await savedPage(path);
    if (!copy) return first ?? (await network);
    network.catch(() => {});
    return copy;
  } catch {
    return (await savedPage(path)) ?? notSaved();
  }
}

function notSaved() {
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · Bulsa</title>
<style>:root{color-scheme:light dark}body{font:16px system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;margin:0;padding:24px;text-align:center;background:light-dark(#fafaf9,#0c0a09);color:light-dark(#1c1917,#f5f5f4)}a{display:inline-block;margin:6px;padding:12px 18px;border-radius:8px;background:#0f766e;color:#fff;text-decoration:none}</style>
<h1 style="font-size:20px">You're offline</h1><p>This screen isn't saved on this device yet.</p><p><a href="">Try again</a><a href="/">Home</a></p></html>`;
  return new Response(html, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
}

async function clear() {
  epoch++;
  await caches.delete(PAGES);
}

function save(force) {
  if (saving) {
    again ||= force;
    return saving;
  }
  saving = (async () => {
    try {
      do {
        const f = force || again;
        again = false;
        await saveAll(f);
      } while (again);
    } catch {
      // Offline or signed out. The last good copies stay.
    } finally {
      saving = null;
    }
  })();
  return saving;
}

async function saveAll(force) {
  if (!force) {
    const home = await savedPage("/");
    if (home && Date.now() - Number(home.headers.get("x-saved-at")) < FRESH_MS) return;
  }
  const mine = epoch;
  const files = new Set();
  const done = new Set();
  let failed = false;
  const run = async (paths) => {
    const left = [...paths];
    const worker = async () => {
      for (let p = left.shift(); p; p = left.shift()) {
        if (await savePage(p, mine, files).catch(() => false)) done.add(p);
        else failed = true;
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  };
  await run(MAIN);
  if (mine !== epoch || !done.has("/utang")) return;
  const list = await (await savedPage("/utang"))?.text();
  await run(new Set([...(list ?? "").matchAll(/href="(\/utang\/[\w-]+)"/g)].map((m) => m[1]).slice(0, 40)));
  if (failed || mine !== epoch) return;
  // Everything is fresh: drop what no saved screen uses, like a deleted utang or files from an old version.
  const pages = await caches.open(PAGES);
  for (const r of await pages.keys()) if (!done.has(new URL(r.url).pathname)) await pages.delete(r);
  const store = await caches.open(FILES);
  for (const r of await store.keys()) if (!files.has(new URL(r.url).pathname)) await store.delete(r);
}

async function savePage(path, mine, files) {
  const res = await fetch(path, { cache: "no-store", credentials: "same-origin", headers: { accept: "text/html" } });
  if (res.redirected && new URL(res.url).pathname === "/login") {
    if (mine === epoch) await clear();
    return false;
  }
  const html = await res.text();
  // The marker comes after a page's data. An error page doesn't have it, so it can't replace a good copy.
  if (!res.ok || !html.includes('data-loaded-at="')) return false;
  const used = new Set(["/icon.svg", ...(html.match(/\/(?:_next\/static|brands)\/[^"'\\\s)<>&?]+/g) ?? [])]);
  const store = await caches.open(FILES);
  for (const f of used) {
    files.add(f);
    if (await store.match(f)) continue;
    const file = await fetch(f);
    if (file.ok) await store.put(f, file);
    else if (f.startsWith("/_next/")) return false;
  }
  if (mine !== epoch) return false;
  const headers = { "content-type": "text/html; charset=utf-8", "x-saved-at": String(Date.now()) };
  await (await caches.open(PAGES)).put(path, new Response(html.replace("<html", '<html data-offline="saved"'), { headers }));
  if (mine !== epoch) await caches.delete(PAGES);
  return true;
}
