"use client";

import { useState } from "react";
import { formatDate } from "@/lib/dates";
import type { BalancePoint } from "@/lib/history";
import { formatPeso } from "@/lib/money";

const W = 320;
const H = 96;

/** Balance per day. Drag, tap or use the arrow keys to read any day; `onPick` gets it, or null when let go. */
export function BalanceChart({ points, label, onPick }: { points: BalancePoint[]; label: string; onPick: (p: BalancePoint | null) => void }) {
  const [at, setAt] = useState<number | null>(null);
  const values = points.map((p) => p.centavos);
  const top = Math.max(...values, 0);
  const low = Math.min(...values, 0);
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => 6 + (1 - (v - low) / (top - low || 1)) * (H - 12);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.centavos).toFixed(1)}`).join("");
  const shown = Math.min(at ?? points.length - 1, points.length - 1);
  const p = points[shown];

  function pick(i: number | null) {
    setAt(i);
    onPick(i == null ? null : points[i]);
  }
  function fromPointer(e: React.PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    pick(Math.round(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * (points.length - 1)));
  }

  return (
    <div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={shown}
        aria-valuetext={`${formatDate(p.date)}: ${formatPeso(p.centavos)}`}
        className="relative h-24 cursor-crosshair touch-pan-y select-none rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        onPointerDown={fromPointer}
        onPointerMove={fromPointer}
        onPointerLeave={() => pick(null)}
        onPointerCancel={() => pick(null)}
        onBlur={() => pick(null)}
        onKeyDown={(e) => {
          const to = { ArrowLeft: shown - 1, ArrowRight: shown + 1, Home: 0, End: points.length - 1 }[e.key];
          if (to == null) return;
          e.preventDefault();
          pick(Math.max(0, Math.min(points.length - 1, to)));
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible text-primary" aria-hidden>
          <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--border)" vectorEffect="non-scaling-stroke" />
          <path d={`${line}L${W} ${y(0)}L0 ${y(0)}Z`} fill="currentColor" opacity="0.1" />
          <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {at != null && <span aria-hidden className="absolute inset-y-0 w-px bg-muted-foreground" style={{ left: `${(x(shown) / W) * 100}%` }} />}
        <span
          aria-hidden
          className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary"
          style={{ left: `${(x(shown) / W) * 100}%`, top: `${(y(p.centavos) / H) * 100}%` }}
        />
      </div>
      <p className="mt-1.5 flex justify-between text-xs text-muted-foreground">
        <span>{formatDate(points[0].date)}</span>
        <span>Today</span>
      </p>
    </div>
  );
}

/** Sideways choice of period or view. */
export function Segments<T extends string | number>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-9 rounded-md px-3 text-xs font-medium ${o.value === value ? "bg-card text-foreground shadow-sm dark:bg-background" : "text-muted-foreground"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
