"use client";

import { useEffect, useRef, useState } from "react";
import { Input, Label } from "@/components/ui/input";
import { asksMonthEnd } from "@/lib/bills";

/** A bill's next due date. On the last day of a short month it asks if the bill is always due at month end. */
export function DueDateField({ date = "", dueDay, className }: { date?: string; dueDay?: number; className?: string }) {
  const [picked, setPicked] = useState(date);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const onReset = () => setPicked(date);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [date]);

  return (
    <div ref={ref} className={className}>
      <Label>
        Next due date
        <Input name="next_due_date" type="date" required defaultValue={date} onChange={(e) => setPicked(e.target.value)} />
      </Label>
      {asksMonthEnd(picked, date, dueDay) && (
        <label className="mt-2 flex min-h-11 items-center gap-2 text-sm [form:has([name=repeat-unit][value=days]:checked)_&]:hidden">
          <input type="hidden" name="has_month_end" value="1" />
          <input type="checkbox" name="month_end" defaultChecked={picked === date && dueDay === 31} className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
          Always due on the last day of the month
        </label>
      )}
    </div>
  );
}
