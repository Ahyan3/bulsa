"use client";

import { useEffect, useRef, useState } from "react";
import { checkLoan, compareText, lowText, type Impact, type Outlook } from "@/lib/borrow";
import { monthLabel } from "@/lib/budget";
import { useToday } from "@/lib/connection";
import { formatPeso, parsePeso } from "@/lib/money";
import { planInstallments, type PlannedInstallment } from "@/lib/schedule";
import type { Frequency } from "@/lib/types";
import { cn } from "@/lib/utils";

export const planDates = (plan: PlannedInstallment[]) => plan.map((p) => ({ date: p.due_date, amount: p.amount_centavos }));

/** How low the wallets go with the loan. `note` says what else to know, like a fee that isn't known. */
export function LoanImpact({ impact, note }: { impact: Impact; note?: string }) {
  const short = impact.after.short != null;
  return (
    <div className={cn("grid gap-1 rounded-lg p-2.5 text-sm", short ? "bg-destructive/10 text-destructive" : "bg-muted")}>
      <p className="font-medium">{lowText(impact.after, true)}</p>
      {compareText(impact).map((t) => (
        <p key={t}>{t}</p>
      ))}
      <p className={cn("text-xs", !short && "text-muted-foreground")}>
        Counts your pay and every due{impact.buffer > 0 && `, and keeps your ${formatPeso(impact.buffer)} buffer`}.{note && ` ${note}`}
      </p>
    </div>
  );
}

const SPENT = "The money you borrow counts as already spent.";

/** The warning before saving a loan. The box to save it anyway shows only when there is something to warn about. */
export function LoanCheck({ outlook, plan, cap, today }: { outlook: Outlook; plan: PlannedInstallment[]; cap: number; today: string }) {
  if (!plan.length) return null;
  const { impact, short, overCap } = checkLoan(outlook, planDates(plan), cap, today);
  return (
    <div aria-live="polite" className="col-span-2 grid gap-2 empty:hidden">
      {impact && <LoanImpact impact={impact} note={SPENT} />}
      {overCap && (
        <p className="text-sm text-destructive">
          Utang in {monthLabel(overCap.month)} would reach {formatPeso(overCap.total)}, over your {formatPeso(cap)} cap.
        </p>
      )}
      {(short || overCap) && (
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="over_cap_ok" className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
          Add anyway
        </label>
      )}
    </div>
  );
}

/** LoanCheck for the Add utang form, from what is typed in it so far. */
export function UtangCheck({ outlook, cap, today: serverToday }: { outlook: Outlook; cap: number; today: string }) {
  const box = useRef<HTMLDivElement>(null);
  const today = useToday(serverToday);
  const [plan, setPlan] = useState<PlannedInstallment[]>([]);
  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    const read = () => {
      const fd = new FormData(form);
      const get = (k: string) => String(fd.get(k) ?? "");
      const total = parsePeso(get("total")) ?? 0;
      const count = Number(get("count"));
      const first = get("first_due_date");
      const ready = total > 0 && Number.isInteger(count) && count >= 1 && count <= 120 && /^2\d{3}-\d{2}-\d{2}$/.test(first);
      setPlan(ready ? planInstallments(total, count, get("frequency") as Frequency, first) : []);
    };
    read();
    form.addEventListener("input", read);
    return () => form.removeEventListener("input", read);
  }, []);
  return (
    <div ref={box} className="col-span-2 empty:hidden">
      <LoanCheck outlook={outlook} plan={plan} cap={cap} today={today} />
    </div>
  );
}
