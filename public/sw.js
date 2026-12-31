// Keeps a read-only copy of the main screens, so Bulsa opens without internet.
// Online, every screen still comes from the network. Copies are only a fallback, and each one is marked
// data-offline="saved" so the page says when its numbers are from.
// Don't rename these two: a new version of this file has to keep the copies people already have.
const PAGES = "bulsa-pages";
const FILES = "bulsa-files";
const MAIN = ["/", "/wallets", "/payments", "/utang/plan", "/activity", "/activity/spending", "/allowance", "/profile"];
const PAGE = /^\/(?:payments|utang\/[\w-]+|wallets|activity(?:\/spending)?|allowance|profile)?$/;
// Utang and Bills are one screen now. Old addresses open it here too, so they work without internet.
const MOVED = { "/utang": "/payments#utang", "/bills": "/payments#bills" };
const FRESH_MS = 5 * 60 * 1000;
const SLOW_MS = 4000;
const LOST_MS = 30 * 1000;

let epoch = 0; // Goes up when copies are cleared, so a save that is still running can't put them back.
let lostUntil = 0; // Nothing got through just now. Until then a saved screen opens right away.
let waitFrom = 0; // When the oldest request still waiting for an answer began.
let lastTab = 0;
let saving = null;
let again = false;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      await moveOldCopies().catch(() => {});
      await self.clients.claim();
    })(),
  );
});

/** Earlier versions kept their copies under numbered names. Newest first, so older ones only fill gaps. */
async function moveOldCopies() {
  const old = (await caches.keys()).filter((n) => /^bulsa-(?:pages|files)-v\d+$/.test(n)).sort().reverse();
  for (const name of old) {
    const from = await caches.open(name);
    const to = await caches.open(name.startsWith("bulsa-pages") ? PAGES : FILES);
    for (const req of await from.keys()) if (!(await to.match(req))) await to.put(req, await from.match(req));
    await caches.delete(name);
  }
}

self.addEventListener("message", (e) => {
  if (e.data?.type === "save") e.waitUntil(save(Boolean(e.data.force)));
  if (e.data?.type === "clear") e.waitUntil(clear());
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.has("ping")) return e.respondWith(reach(e.request));
  // Signing out, or in as someone else: the copies are no longer theirs to see.
  if (url.pathname.startsWith("/auth/")) return e.waitUntil(clear());
  if (e.request.method !== "GET") return;
  if (e.request.mode === "navigate") {
    if (MOVED[url.pathname]) return e.respondWith(Response.redirect(url.hash ? `/payments${url.hash}` : MOVED[url.pathname]));
    if (PAGE.test(url.pathname)) e.respondWith(openPage(e, url.pathname, !url.search));
  } else if (isTab(e.request, url)) {
    e.respondWith(openTab(e.request, url.pathname));
  } else if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(savedFile(url.pathname).then((hit) => hit ?? fetch(e.request)));
  } else if (/\.(?:png|svg|ico)$/.test(url.pathname)) {
    e.respondWith(fetch(e.request).catch(async () => (await savedFile(url.pathname)) ?? Response.error()));
  }
});

const savedFile = async (path) => (await caches.open(FILES)).match(path, { ignoreSearch: true });
const savedPage = async (path) => (await caches.open(PAGES)).match(path);

const lost = () => !self.navigator.onLine || Date.now() < lostUntil;

/** Asks the network. Any answer means it is back. */
async function reach(request) {
  const res = await fetch(request);
  lostUntil = waitFrom = 0;
  return res;
}

/**
 * The answer, or undefined after 4 seconds without any: a phone can show signal while nothing gets through, like when
 * load runs out. Tapping more tabs in that time doesn't start the 4 seconds again.
 */
async function inTime(network) {
  waitFrom ||= Date.now();
  let timer;
  const slow = new Promise((r) => (timer = setTimeout(r, Math.max(waitFrom + SLOW_MS - Date.now(), 0))));
  const res = await Promise.race([network, slow]).finally(() => clearTimeout(timer));
  if (!res) lostUntil = Date.now() + LOST_MS;
  waitFrom = 0;
  return res;
}

/** Tapping a tab only asks for that screen's data. Getting ready for a tap, and refreshing the screen you are on, don't count. */
function isTab(request, url) {
  if (!request.headers.get("rsc") || request.headers.get("next-router-prefetch") || !PAGE.test(url.pathname)) return false;
  if ([...url.searchParams.keys()].some((k) => k !== "_rsc")) return false;
  return !request.referrer || new URL(request.referrer).pathname !== url.pathname;
}

/** An error makes Next.js open the screen as a whole page instead, and openPage has the copy. Waiting would show a loading screen forever. */
async function openTab(request, path) {
  const mine = ++lastTab;
  if (!(await savedPage(path))) return reach(request);
  if (lost()) return Response.error();
  const network = reach(request).catch(() => Response.error());
  const res = await inTime(network);
  // Another tab was tapped after this one: that one opens, not this one.
  return res ?? (mine === lastTab ? Response.error() : network);
}

/** `plain`: nothing after a "?" in the address. A search is never saved, but without internet its screen still opens. */
async function openPage(e, path, plain) {
  const mine = epoch;
  const network = reach(e.request);
  // Every screen opened online is saved right then, even if the app is closed a moment later.
  e.waitUntil(network.then((res) => (res.ok && plain ? keepPage(path, res.clone(), mine, new Set()) : false)).catch(() => {}));
  try {
    const copy = await savedPage(path);
    if (copy && lost()) return copy;
    const first = await (copy ? inTime(network) : network);
    return first && first.status < 500 ? first : (copy ?? first);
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
    const saved = await Promise.all(MAIN.map(savedPage));
    if (saved.every((p) => p && Date.now() - Number(p.headers.get("x-saved-at")) < FRESH_MS)) return;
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
  if (mine !== epoch || !done.has("/payments")) return;
  const list = await (await savedPage("/payments"))?.text();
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
  return keepPage(path, res, mine, files);
}

async function keepPage(path, res, mine, files) {
  const html = await res.text();
  // The marker comes after a page's data. An error page doesn't have it, so it can't replace a good copy.
  if (!res.ok || !html.includes('data-loaded-at="')) return false;
  const used = new Set(["/icon.svg", ...(html.match(/\/(?:_next\/static|brands)\/[^"'\\\s)<>&?]+/g) ?? [])]);
  const store = await caches.open(FILES);
  for (const f of used) {
    files.add(f);
    // Files under /_next/static never change. Logos and the icon can, so those are checked again.
    const fixed = f.startsWith("/_next/");
    if (fixed && (await store.match(f))) continue;
    const file = await fetch(f).catch(() => null);
    if (file?.ok) await store.put(f, file);
    else if (fixed) return false;
  }
  if (mine !== epoch) return false;
  const headers = { "content-type": "text/html; charset=utf-8", "x-saved-at": String(Date.now()) };
  await (await caches.open(PAGES)).put(path, new Response(html.replace("<html", '<html data-offline="saved"'), { headers }));
  if (mine !== epoch) await caches.delete(PAGES);
  return true;
}
