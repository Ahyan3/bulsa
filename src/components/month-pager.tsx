"use client";

import { useState } from "react";
import { swipeWay, resist, useSwipe } from "@/lib/swipe";
import { cn } from "@/lib/utils";

export type MonthPage = { key: string; title: string; total?: string; content: React.ReactNode };

function Arrow({ label, d, onClick }: { label?: string; d: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label ?? "No more months"} disabled={!label} onClick={onClick} className="press flex h-10 w-10 items-center justify-center rounded-full text-primary hover:bg-muted disabled:opacity-30">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={d} />
      </svg>
    </button>
  );
}

/** One page at a time: swipe left for the next month, right for the one before, or use the arrows. All pages are in the page already, so it works offline. */
export function MonthPager({ pages, home }: { pages: MonthPage[]; /** Key of the page it opens on. */ home: string }) {
  const [picked, setPicked] = useState(home);
  const [from, setFrom] = useState<-1 | 0 | 1>(0); // Side the page slides in from.
  const [drag, setDrag] = useState<number | null>(null);
  // The picked month can go away once its last payment is made.
  const found = pages.findIndex((p) => p.key === picked);
  const at = found >= 0 ? found : pages.findIndex((p) => p.key === home);
  const before = pages[at - 1];
  const after = pages[at + 1];

  function go(way: -1 | 1) {
    const to = pages[at + way];
    if (!to) return;
    setPicked(to.key);
    setFrom(way);
  }

  const swipe = useSwipe({
    onMove: (dx) => setDrag(resist(dx, after ? -innerWidth : 0, before ? innerWidth : 0)),
    onEnd: (dx, velocity) => {
      setDrag(null);
      const way = swipeWay(dx, velocity, 70);
      if (way) go(way === 1 ? -1 : 1);
    },
  });

  return (
    <section className="grid gap-2">
      <div className="-my-1 flex items-center justify-between gap-3">
        <h2 aria-live="polite" className="min-w-0 font-semibold">
          {pages[at].title} {pages[at].total && <span className="font-normal text-muted-foreground tabular">{pages[at].total}</span>}
        </h2>
        {pages.length > 1 && (
          <div className="-mr-2 flex shrink-0">
            <Arrow label={before && `Show ${before.title}`} d="m15 6-6 6 6 6" onClick={() => go(-1)} />
            <Arrow label={after && `Show ${after.title}`} d="m9 6 6 6-6 6" onClick={() => go(1)} />
          </div>
        )}
      </div>
      {/* Clipped at the screen's edge on phones, not at the cards. */}
      <div {...swipe} className="touch-pan-y max-lg:-mx-4 max-lg:-my-1 max-lg:overflow-clip max-lg:px-4 max-lg:py-1">
        <div style={drag ? { transform: `translateX(${drag}px)` } : undefined} className={cn(drag == null && "transition-transform duration-200 ease-out")}>
          {pages.map((p, n) => (
            <div key={p.key} hidden={n !== at} className={cn(n === at && from === 1 && "page-next", n === at && from === -1 && "page-back")}>
              {p.content}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
