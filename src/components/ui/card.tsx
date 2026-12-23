import * as React from "react";
import { cn } from "@/lib/utils";
import { addDays, formatDate, relativeDue } from "@/lib/dates";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-border bg-card p-4 shadow-sm", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-sm font-semibold text-muted-foreground", className)} {...props} />;
}

export function Badge({
  className,
  tone = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: "default" | "danger" | "success" | "warn" }) {
  const tones = {
    default: "bg-muted text-foreground",
    danger: "bg-destructive/15 text-destructive",
    success: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    warn: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  };
  return (
    <span
      className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", tones[tone], className)}
      {...props}
    />
  );
}

/** Due date, colored by how close it is: red when late, amber within 3 days. */
export function DueBadge({ date, today }: { date: string; today: string }) {
  return (
    <Badge tone={date < today ? "danger" : date <= addDays(today, 3) ? "warn" : "default"}>
      {formatDate(date)} · {relativeDue(date, today)}
    </Badge>
  );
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
