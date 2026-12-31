"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Show = "all" | "utang" | "bills";
const TABS: { show: Show; label: string }[] = [
  { show: "all", label: "All" },
  { show: "utang", label: "Utang" },
  { show: "bills", label: "Bills" },
];
/** What an address opens: /payments#utang. Any other hash is the id of something to scroll to, and shows all. */
const OPENS: Record<string, Show> = { utang: "utang", bills: "bills", available: "utang", "credit-lines": "utang" };

/**
 * Everything is in the page already and the filter only hides, so it works offline and changes at once.
 * `data-show` is what the page's `in-data-[show=…]` classes follow.
 */
export function PaymentsView({ header, actions, children }: { header: React.ReactNode; actions: React.ReactNode; children: React.ReactNode }) {
  const [{ show, jump }, setView] = useState<{ show: Show; jump: string }>({ show: "all", jump: "" });

  // Next keeps this page when you leave, and runs this again when you come back.
  useLayoutEffect(() => {
    const read = () => {
      const hash = location.hash.slice(1);
      setView({ show: OPENS[hash] ?? "all", jump: hash });
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);

  // After the filter is applied: before that, the place to scroll to can still be hidden.
  useLayoutEffect(() => {
    if (jump) document.getElementById(jump)?.scrollIntoView();
  }, [show, jump]);

  function pick(next: Show) {
    setView({ show: next, jump: "" });
    // In the address, so Back from an utang returns to the same filter.
    history.replaceState(null, "", next === "all" ? location.pathname : `#${next}`);
  }

  // The space at the end keeps the + button off the last card.
  return (
    <div data-show={show} className="relative grid gap-4 pb-12">
      {header}
      <div role="group" aria-label="Show" className="flex gap-2 lg:w-80">
        {TABS.map((t) => (
          <button
            key={t.show}
            type="button"
            aria-pressed={show === t.show}
            onClick={() => pick(t.show)}
            className={cn(
              "press min-h-11 flex-1 rounded-md border px-2 text-sm font-medium lg:min-h-10",
              show === t.show ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-muted/40",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {actions}
      <div className={cn("grid gap-4 lg:items-start lg:gap-6", show === "utang" && "lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]")}>{children}</div>
    </div>
  );
}
