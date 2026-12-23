"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { ToastMessage } from "@/lib/types";

// Kept outside the forms: a form often disappears once it saves (a paid due leaves the list).
let current: (ToastMessage & { id: number }) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(message: string | ToastMessage) {
  const t = typeof message === "string" ? { text: message } : message;
  current = { ...t, id: Date.now() };
  emit();
  clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    emit();
  }, t.detail || t.party ? 5000 : 3000);
}

const COLORS = ["#14b8a6", "#f59e0b", "#ec4899", "#3b82f6", "#84cc16"];

/** A short burst for a finished utang. Hidden when the phone asks for less motion. */
function Confetti() {
  return (
    <div aria-hidden className="confetti absolute inset-x-0 bottom-0">
      {Array.from({ length: 28 }, (_, i) => (
        <i
          key={i}
          style={
            {
              backgroundColor: COLORS[i % COLORS.length],
              animationDelay: `${(i % 7) * 30}ms`,
              "--x": `${(i - 13.5) * 0.85}rem`,
              "--y": `${-14 - ((i * 7) % 11) * 1.6}rem`,
              "--r": `${(i % 2 ? 1 : -1) * (240 + i * 23)}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function Toaster() {
  const t = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => null,
  );
  const ref = useRef<HTMLDivElement>(null);
  // As a popover it sits above any open dialog. Reopening it puts it on top again.
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (t) el.showPopover();
  }, [t]);

  return (
    <div
      ref={ref}
      popover="manual"
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-20 top-auto z-20 m-0 w-full lg:bottom-6 lg:left-60 lg:w-auto justify-center overflow-visible border-0 bg-transparent px-4 py-0 open:flex"
    >
      {t?.party && <Confetti key={`c${t.id}`} />}
      {t && (
        <div key={t.id} className="toast-in relative flex max-w-sm items-center gap-3 rounded-2xl bg-foreground px-4 py-3 text-sm text-background shadow-lg">
          <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-emerald-400 dark:text-emerald-600" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="10" opacity="0.35" />
            <path className="draw" pathLength={1} d="m7.5 12.5 3 3 6-6.5" />
          </svg>
          <div className="min-w-0">
            <p className="font-medium">{t.text}</p>
            {t.detail && <p className="text-xs opacity-80 tabular">{t.detail}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
