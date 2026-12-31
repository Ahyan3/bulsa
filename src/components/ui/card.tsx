import * as React from "react";
import { cn } from "@/lib/utils";

export { Badge } from "@/components/ui/badge";
export { DueBadge } from "@/components/due-badge";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-border bg-card p-4 shadow-sm", className)} {...props} />;
}

/** For the SwipeCard around a Card: its corners cut off the buttons underneath, and the shadow. */
export const CARD = "rounded-xl shadow-sm";

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-sm font-semibold text-muted-foreground", className)} {...props} />;
}

/** `over`: the bar turns red once it passes 100%. */
export function Progress({ value, over = false, className }: { value: number; over?: boolean; className?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div className={cn("grow h-full rounded-full", over && value > 100 ? "bg-destructive" : "bg-primary")} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** How far along something is. Without an end there is only a line, as tall as the blocks, so cards with and without one match. */
export function Track({ paid = 0, total, children }: { paid?: number; total?: number | null; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      {total ? <Steps paid={paid} total={total} /> : <span aria-hidden className="flex h-2 items-center"><span className="h-px w-full bg-border" /></span>}
      <div className="flex justify-between gap-3 whitespace-nowrap text-xs text-muted-foreground tabular">{children}</div>
    </div>
  );
}

/** One block per installment, so each payment fills a block. Long schedules use a plain bar. */
export function Steps({ paid, total }: { paid: number; total: number }) {
  if (total > 24) return <Progress value={(paid / total) * 100} />;
  return (
    <div className="flex gap-1" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
          {i < paid && <span className="grow block h-full bg-primary" style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }} />}
        </span>
      ))}
    </div>
  );
}
