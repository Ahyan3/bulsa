"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { toast } from "@/components/toast";
import { canReach, clearSaved, connection, saveForOffline, setLoadedAt, setOffline, useConnection } from "@/lib/connection";
import { TZ } from "@/lib/dates";
import { cn } from "@/lib/utils";

const PULL = 72; // How far to drag before letting go refreshes.

const STALE_MS = 5 * 60_000;

const manilaDay = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(at);

function timeText(at: number) {
  const today = manilaDay(at) === manilaDay(Date.now());
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: TZ,
    hour: "numeric",
    minute: "2-digit",
    ...(today ? {} : { weekday: "short", month: "short", day: "numeric" }),
  }).format(at);
}

/** Put in every page after its data loads. Says how old the numbers are, and marks the page as good to save. */
export function LoadedAt({ at }: { at: number }) {
  useEffect(() => setLoadedAt(at), [at]);
  return <time hidden data-loaded-at={at} />;
}

/** On the sign-in page: nobody is signed in, so nothing may stay on the device. */
export function ClearSaved() {
  useEffect(() => void clearSaved(), []);
  return null;
}

/** Greys out buttons and fields that need internet. */
export function NeedsInternet({ children }: { children: React.ReactNode }) {
  const { offline } = useConnection();
  return <fieldset disabled={offline} className="contents">{children}</fieldset>;
}

function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 11.5A8 8 0 1 0 17.7 17.6M20 5v6.5h-6.5" />
    </svg>
  );
}

/** Top of every screen: pull down to refresh, and while offline, a notice of when the numbers are from. */
export function ConnectionBar() {
  const router = useRouter();
  const { loadedAt } = useConnection();
  const [checking, setChecking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [pull, setPull] = useState(0);
  const busy = checking || refreshing;
  const busyRef = useRef(false);

  // Back online. A saved page has to be replaced by the real one; a live page only needs new numbers.
  function reload() {
    if (connection().saved) return location.reload();
    setOffline(false);
    startRefresh(() => router.refresh());
  }

  async function refresh() {
    if (busyRef.current) return;
    busyRef.current = true;
    setChecking(true);
    const ok = await canReach();
    busyRef.current = false;
    setChecking(false);
    if (ok) return reload();
    setOffline(true);
    const at = connection().loadedAt;
    toast({ text: "Still offline", detail: at ? `Showing your numbers from ${timeText(at)}.` : "Showing your last saved numbers." });
  }

  const onRefresh = useEffectEvent(refresh);
  const onBack = useEffectEvent(reload);
  // Reopened after a while, or on another day: what's due, "today" and the balances may all have changed.
  const onReturn = useEffectEvent(() => {
    const at = connection().loadedAt;
    if (!at || (Date.now() - at < STALE_MS && manilaDay(at) === manilaDay(Date.now()))) return;
    if (document.querySelector("dialog[open]") || document.activeElement?.matches("input, textarea, select")) return;
    startRefresh(() => router.refresh());
  });

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then(() => navigator.serviceWorker.ready)
        .then(() => saveForOffline(false))
        .catch(() => {});
    }
    // The app's own marker: requests that pass through sw.js don't carry its user agent.
    if (window.BulsaApp) document.cookie = "bulsa_app=1; path=/; max-age=31536000; samesite=lax; secure";

    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const ok = await canReach();
      if (ok && connection().offline) onBack();
      else if (ok) onReturn();
      else if (!ok) setOffline(true);
    };
    const down = () => setOffline(true);
    // A new sw.js just took over: have it save every screen again.
    const swapped = () => saveForOffline(true);
    navigator.serviceWorker?.addEventListener("controllerchange", swapped);
    window.addEventListener("offline", down);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    const poll = setInterval(() => connection().offline && check(), 15_000);
    return () => {
      navigator.serviceWorker?.removeEventListener("controllerchange", swapped);
      window.removeEventListener("offline", down);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    let dist = 0;
    const begin = (e: TouchEvent) => {
      dist = 0;
      start = window.scrollY <= 0 && e.touches.length === 1 && !document.querySelector("dialog[open]") ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const dx = Math.abs(e.touches[0].clientX - start.x);
      const dy = e.touches[0].clientY - start.y;
      // Sideways (a chart or the wallet strip) or scrolling down the page: not a pull.
      if (dist === 0 && (dx > Math.abs(dy) || dy < 0)) {
        if (dx > 8 || dy < -8) start = null;
        return;
      }
      if (window.scrollY > 0) {
        start = null;
        dist = 0;
      } else dist = Math.min(Math.max(dy, 0) * 0.5, PULL * 1.4);
      setPull(dist);
    };
    const end = () => {
      if (start && dist >= PULL) onRefresh();
      start = null;
      dist = 0;
      setPull(0);
    };
    document.addEventListener("touchstart", begin, { passive: true });
    document.addEventListener("touchmove", move, { passive: true });
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", end);
    return () => {
      document.removeEventListener("touchstart", begin);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", end);
    };
  }, []);

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-20 flex justify-center"
        style={{ transform: `translateY(${busy ? 12 : pull - 48}px)`, opacity: busy || pull > 8 ? 1 : 0, transition: pull ? "none" : "transform .2s, opacity .2s" }}
      >
        <span className={cn("flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card shadow-md", pull >= PULL && "text-primary")}>
          <span style={{ transform: `rotate(${pull * 3}deg)` }}>
            <RefreshIcon className={cn("h-5 w-5", busy && "animate-spin")} />
          </span>
        </span>
      </div>

      {/* Shown by globals.css from <html data-offline>, so a saved page is marked before its scripts run. */}
      <div role="status" className="offline-only sticky top-2 z-10 mb-4 flex items-center gap-3 rounded-xl border border-amber-500/50 bg-amber-100 p-3 text-sm text-amber-950 shadow-sm dark:bg-amber-950 dark:text-amber-100">
        <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4-2.4M19 13a10 10 0 0 0-3-2M12 20h.01M2 9a15 15 0 0 1 4-2.6M22 9a15 15 0 0 0-11-4" />
        </svg>
        <p className="min-w-0 flex-1">
          <b className="block font-semibold">{loadedAt ? `Offline. Last updated ${timeText(loadedAt)}` : "Offline. Showing saved numbers"}</b>
          <span className="text-xs">You can look around and log spending or income. Other changes need internet.</span>
        </p>
        <button type="button" onClick={refresh} disabled={busy} className="press min-h-11 shrink-0 rounded-md px-2 font-semibold underline">
          {busy ? "Checking…" : "Try again"}
        </button>
      </div>
    </>
  );
}
