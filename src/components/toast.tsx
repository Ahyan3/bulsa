"use client";

import { useSyncExternalStore } from "react";

// Kept outside the forms: a form often disappears once it saves (a paid due leaves the list).
let current: { id: number; text: string } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(text: string) {
  current = { id: Date.now(), text };
  emit();
  clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    emit();
  }, 3000);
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
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-20 flex justify-center px-4">
      {t && (
        <p key={t.id} className="toast-in max-w-sm rounded-xl bg-foreground px-4 py-2.5 text-sm font-medium text-background shadow-lg">
          {t.text}
        </p>
      )}
    </div>
  );
}
