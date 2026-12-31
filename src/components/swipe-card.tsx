"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/modal";
import { useConnection } from "@/lib/connection";
import { resist, swipeWay, useSwipe } from "@/lib/swipe";
import { cn } from "@/lib/utils";

const ICON = {
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  delete: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  pay: "M3 7h18v11H3zM12 15a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6.5 10.5v4M17.5 10.5v4",
  history: "M4 12a8 8 0 1 0 2.3-5.7L4 8.5M4 4v4.5h4.5M12 8v4.5l3 1.5",
  spend: "M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6M9 12h6",
  income: "M12 4v11M7.5 10.5 12 15l4.5-4.5M4 20h16",
  repeat: "M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3",
  skip: "M5 5l9 7-9 7zM18 5v14",
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
};

export type SwipeAction = {
  label: string;
  icon: keyof typeof ICON;
  /** Heading of the dialog it opens. */
  title: string;
  body: React.ReactNode;
  /** Only shows something, so it works offline too. */
  view?: boolean;
};

const TILE = 76; // px, one button
type Side = "start" | "end";

/**
 * Phones: drag the card right for `start` (edit, delete), left for `end`. Each button opens a dialog, so a swipe
 * alone never changes anything. The buttons sit under the card, where Tab and screen readers reach them too.
 * On a computer it is only the card, so what they do also needs a place there.
 */
export function SwipeCard({
  name,
  start = [],
  end = [],
  fill,
  className,
  children,
}: {
  /** What the card is about, for screen readers: "Edit, Netflix". */
  name: string;
  start?: SwipeAction[];
  end?: SwipeAction[];
  /** For a card in a grid: as tall as the ones beside it. Never for rows in a list, where each would become as tall as the whole list. */
  fill?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const { offline } = useConnection();
  const [side, setSide] = useState<Side | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<string | null>(null); // Kept while the dialog closes.
  const [used, setUsed] = useState<string[]>([]); // What a dialog shows is only built once opened.

  const all = [...start, ...end];
  const max = start.length * TILE;
  const min = -end.length * TILE;
  const rest = side === "start" ? max : side === "end" ? min : 0;
  const offset = drag ?? rest;

  const swipe = useSwipe({
    onMove: (dx) => setDrag(resist(rest + dx, min, max)),
    onEnd: (dx, velocity) => {
      setDrag(null);
      const way = swipeWay(dx, velocity, TILE / 2);
      if (way === 0) return;
      if (side) setSide((way === 1) === (side === "start") ? side : null);
      else if (way === 1 && start.length) setSide("start");
      else if (way === -1 && end.length) setSide("end");
    },
  });

  // Touching anything else puts the card back.
  useEffect(() => {
    if (!side) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setSide(null);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [side]);

  const tiles = (list: SwipeAction[], at: Side) =>
    list.length > 0 && (
      <div
        className={cn("absolute inset-y-0 flex transition-opacity lg:hidden", at === "start" ? "left-0" : "right-0", (at === "start" ? offset > 0 : offset < 0) ? "" : "pointer-events-none opacity-0")}
        // Tab landed on a button under the card: move the card off it.
        onKeyUp={(e) => e.key === "Tab" && setSide(at)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setSide((s) => (s === at ? null : s))}
      >
        {list.map((a) => (
          <button
            key={a.label}
            type="button"
            aria-haspopup="dialog"
            aria-label={`${a.label}, ${name}`}
            disabled={offline && !a.view}
            style={{ width: TILE }}
            onClick={() => {
              setUsed((u) => (u.includes(a.label) ? u : [...u, a.label]));
              setCurrent(a.label);
              setOpen(true);
              setSide(null);
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-1 px-1 text-center text-xs font-semibold leading-tight focus-visible:-outline-offset-4 focus-visible:outline-current disabled:opacity-50",
              a.icon === "delete" ? "bg-destructive text-destructive-foreground" : at === "end" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
            )}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={ICON[a.icon]} />
            </svg>
            {a.label}
          </button>
        ))}
      </div>
    );

  return (
    <div ref={root} className={cn("min-w-0", fill && "h-full")}>
      <div {...swipe} className={cn("relative touch-pan-y max-lg:overflow-clip", fill && "h-full", className)}>
        {tiles(start, "start")}
        <div
          onClickCapture={(e) => {
            if (!side || (e.target as Element).closest("dialog")) return;
            // A tap on an open card only closes it.
            e.preventDefault();
            e.stopPropagation();
            setSide(null);
          }}
          style={offset ? { transform: `translateX(${offset}px)` } : undefined}
          className={cn("relative z-1 bg-card", fill && "h-full", drag == null && "transition-transform duration-200 ease-out")}
        >
          {children}
        </div>
        {tiles(end, "end")}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={all.find((a) => a.label === current)?.title ?? name}>
        {all.map((a) => used.includes(a.label) && <div key={a.label} hidden={a.label !== current}>{a.body}</div>)}
      </Modal>
    </div>
  );
}
