"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { Input, Label } from "@/components/ui/input";
import { lookAhead, shortPlan, type Dated } from "@/lib/ahead";
import { useToday } from "@/lib/connection";
import { formatDate } from "@/lib/dates";
import { store, useStored } from "@/lib/device";
import { centavosToInput, formatPeso, parsePeso } from "@/lib/money";

const DAILY = "bulsa-daily";

/** Pick what you need a day, and it says how much extra money that takes and by when. The amount stays on this device, and it works offline. */
export function ShortPlan({
  balance,
  pays,
  dues,
  today: serverToday,
  usual,
}: {
  /** Without the savings buffer. */
  balance: number;
  pays: Dated[];
  dues: Dated[];
  today: string;
  /** What was logged a day lately. */
  usual: { perDay: number; from: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const today = useToday(serverToday);
  const kept = Number(useStored(DAILY));
  const daily = Number.isSafeInteger(kept) && kept > 0 ? kept : null;
  const [typed, setTyped] = useState<string | null>(null);
  const safe = lookAhead({ balance, pays, dues, today });
  if (!safe) return null;

  const plan = daily ? shortPlan({ balance, pays, dues, today, daily }) : null;
  const year = (date: string) => date.slice(0, 4) !== today.slice(0, 4);
  const on = (date: string) => formatDate(date, year(date));
  const text = typed ?? (daily ? centavosToInput(daily) : "");
  const bad = text.trim() !== "" && !((parsePeso(text) ?? 0) > 0);

  function change(value: string) {
    setTyped(value);
    const amount = parsePeso(value);
    store(DAILY, amount && amount > 0 ? String(amount) : null);
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="press flex min-h-14 w-full items-center lg:col-span-full justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left shadow-sm hover:bg-muted/40"
      >
        <span className="grid min-w-0 gap-0.5">
          <span className="text-sm font-medium">{daily ? `If you spend ${formatPeso(daily)} a day` : "How much do you need a day?"}</span>
          <span className={`text-xs tabular ${plan?.total ? "font-medium text-destructive" : "text-muted-foreground"}`}>
            {!plan
              ? "See if your money can cover it"
              : plan.total
                ? `You need ${formatPeso(plan.total)} more, the first by ${on(plan.steps[0].day)}`
                : `Covered until ${on(plan.until)}`}
          </span>
        </span>
        <span aria-hidden className="shrink-0 text-muted-foreground">→</span>
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title="What you need a day" typeFirst>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>
              For food, fares and everything else (₱)
              <Input inputMode="decimal" value={text} onChange={(e) => change(e.target.value)} aria-invalid={bad} placeholder="150.00" className="h-14 text-2xl font-semibold tabular md:text-2xl" />
            </Label>
            {bad && <p className="text-sm text-destructive">Enter an amount like 150.00.</p>}
            {usual && usual.perDay > 0 && usual.perDay !== daily && (
              <button type="button" onClick={() => change(centavosToInput(usual.perDay))} className="flex min-h-9 w-fit items-center text-left text-sm font-medium text-primary hover:underline">
                Use {formatPeso(usual.perDay)}, what you logged a day since {formatDate(usual.from)}
              </button>
            )}
          </div>

          <div aria-live="polite" className="grid gap-3">
            {plan &&
              (plan.total === 0 ? (
                <div className="rounded-lg bg-primary/10 p-3 text-sm">
                  <p className="font-semibold">Covered until {on(plan.until)}</p>
                  <p>You can go up to {formatPeso(safe.perDay)} a day without any extra money.</p>
                </div>
              ) : (
                <>
                  <div className="rounded-lg bg-destructive/10 p-3">
                    <p className="text-sm">Extra money you need</p>
                    <p className="text-3xl font-bold tracking-tight tabular">{formatPeso(plan.total)}</p>
                    <p className="text-sm">
                      {safe.perDay > 0 ? `Without it, your money covers ${formatPeso(safe.perDay)} a day.` : "Without it, you run short even if you spend only on dues."}
                    </p>
                  </div>
                  <dl className="divide-y divide-border text-sm">
                    {plan.steps.map((s, n) => (
                      <div key={s.month} className="flex min-h-12 items-center justify-between gap-3 py-2">
                        <dt>
                          <span className="block">By {on(s.day)}</span>
                          {plan.steps.length > 1 && <span className="text-xs text-muted-foreground">{n === 0 ? "First" : "On top of what is above"}</span>}
                        </dt>
                        <dd className="shrink-0 font-semibold tabular">{formatPeso(s.amount)}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Counts every pay and due until {on([...pays, ...dues].reduce((a, d) => (d.date > a ? d.date : a), today))}.
            {plan && plan.total > 0 && " Side income, a gift or a due date moved later closes the gap. A loan doesn't: it comes back as dues."}
          </p>
        </div>
      </Modal>
    </>
  );
}
