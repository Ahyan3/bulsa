"use client";

import { usePickedMonth } from "@/components/picked-month";
import { Card, Progress } from "@/components/ui/card";
import { monthLabel, salaryIn, type PayChange } from "@/lib/budget";
import { formatPeso, shortPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";

export type MonthDue = { month: string; total: number; utang: number; count: number; list: React.ReactNode };

const H = 88; // Tallest bar, in px.

/** What is still to pay, month by month. Tap a bar to see that month against the salary, its payments, and what would be left after it. */
export function MonthDues({ months, salary: salaryNow, payChange, cap, capPercent }: { months: MonthDue[]; salary: number; payChange: PayChange | null; cap: number; capPercent: number }) {
  const { picked, setPicked, projection } = usePickedMonth();
  // The picked month can go away once its last payment is made.
  const current = months.find((m) => m.month === picked) ?? months[0];
  // The dashed line and the text follow the month that is open.
  const salary = salaryIn(current.month, salaryNow, payChange);
  const top = Math.max(salaryNow, salary, ...months.map((m) => m.total), 1);
  const left = salary - current.total;
  const percent = salary > 0 ? Math.round((current.total / salary) * 100) : 0;
  const tight = salary > 0 && percent >= 80;

  return (
    <div className="grid gap-2">
      <Card className="grid gap-3">
        {months.length > 1 && (
          <div className="-mx-4 overflow-x-auto px-4">
            <div role="group" aria-label="Month" className="relative flex w-max min-w-full gap-1">
              {salary > 0 && (
                <span aria-hidden className="pointer-events-none absolute inset-x-0 z-1 border-t-[1.5px] border-dashed border-muted-foreground" style={{ top: 20 + H - (salary / top) * H }} />
              )}
              {months.map((m) => {
                const on = m.month === current.month;
                return (
                  <button
                    key={m.month}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${monthLabel(m.month)}: ${formatPeso(m.total)} still to pay`}
                    onClick={() => setPicked(m.month)}
                    className={cn("flex min-w-13 flex-1 flex-col items-center rounded-lg pb-1.5", on ? "bg-muted" : "lg:hover:bg-muted/60")}
                  >
                    <span className="h-5 text-[0.6875rem] font-semibold leading-5 tabular">{on ? shortPeso(m.total) : ""}</span>
                    <span className="flex items-end" style={{ height: H }}>
                      <span
                        className={cn("block w-6 rounded-t-[4px]", salary > 0 && m.total > salaryIn(m.month, salaryNow, payChange) ? "bg-destructive" : "bg-primary", !on && "opacity-50")}
                        style={{ height: Math.max((m.total / top) * H, 2) }}
                      />
                    </span>
                    <span className={cn("mt-1 text-xs", on ? "font-semibold" : "text-muted-foreground")}>{monthLabel(m.month).slice(0, 3)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div aria-live="polite">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-semibold">{monthLabel(current.month)}</p>
            <p className="text-lg font-semibold tabular">{formatPeso(current.total)}</p>
          </div>
          <p className="text-xs text-muted-foreground">{plural(current.count, "payment")} still to pay</p>
          {salary > 0 && (
            <p className={cn("mt-2 rounded-lg p-2.5 text-sm", left < 0 ? "bg-destructive/10 text-destructive" : tight ? "bg-amber-500/15 text-amber-800 dark:text-amber-300" : "bg-muted")}>
              {left < 0 ? (
                <><b>{formatPeso(-left)} more than your salary.</b> You need other money for this month.</>
              ) : (
                <><b>{tight ? "Tight month. " : ""}{percent}% of your salary.</b> {formatPeso(left)} left to live on.</>
              )}
            </p>
          )}
          {/* The card at the top changes too, but it can be off the screen. */}
          {projection && (
            <p className="mt-2 flex flex-wrap justify-between gap-x-3 text-sm">
              <span>Projected {projection.left < 0 ? "short" : "left"} after {monthLabel(projection.month)}</span>
              <span className={cn("font-semibold tabular", projection.left < 0 && "text-destructive")}>{formatPeso(Math.abs(projection.left))}</span>
            </p>
          )}
        </div>
        {cap > 0 && (
          <div className="grid gap-1.5">
            <p className="flex flex-wrap justify-between gap-x-3 text-xs">
              <span>Utang only</span>
              <span className={`tabular ${current.utang > cap ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
                {formatPeso(current.utang)} of {formatPeso(cap)} cap
              </span>
            </p>
            <Progress value={(current.utang / cap) * 100} over />
            {current.utang > cap && <p className="text-xs text-destructive">Over your {capPercent}% cap. Avoid new utang due this month.</p>}
          </div>
        )}
        {salary > 0 && months.length > 1 && <p className="text-xs text-muted-foreground">Dashed line: your {formatPeso(salary)} salary{payChange && ` in ${monthLabel(current.month)}`}.</p>}
      </Card>
      {months.map((m) => (
        <div key={m.month} hidden={m.month !== current.month} className="grid gap-2 xl:grid-cols-2 xl:items-start [&[hidden]]:hidden">
          {m.list}
        </div>
      ))}
    </div>
  );
}
