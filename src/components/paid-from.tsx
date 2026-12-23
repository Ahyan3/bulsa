"use client";

import { useEffect, useRef, useState } from "react";
import { Choices } from "@/components/choices";
import { Input, Label } from "@/components/ui/input";
import { WalletPicker } from "@/components/wallet-picker";
import { monthLabel } from "@/lib/budget";
import { formatDate } from "@/lib/dates";
import { formatPeso, parsePeso } from "@/lib/money";
import { firstLaterDue, LATER_PREFIX, type PayLater, type PayLaterLender } from "@/lib/paylater";
import { planInstallments } from "@/lib/schedule";
import type { Wallet } from "@/lib/types";
import { cn } from "@/lib/utils";

const MONTHS = [1, 3, 6, 12].map((n) => ({ value: String(n), label: n === 1 ? "1 month" : `${n}` }));

type Draft = { amount: string; on: string; count: string; total: string };

/** "Paid from" when logging spending: a wallet, or a pay-later app that turns the purchase into utang. */
export function PaidFrom({ wallets, later, today, walletId, className }: { wallets: Wallet[]; later: PayLater; today: string; walletId?: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState("");
  const blank: Draft = { amount: "", on: today, count: "1", total: "" };
  const [draft, setDraft] = useState(blank);
  const lender = later.lenders.find((l) => LATER_PREFIX + l.id === source);

  // The amount and date are elsewhere in the form, so read them as they change.
  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    const read = () => {
      const fd = new FormData(form);
      const get = (k: string) => String(fd.get(k) ?? "");
      setDraft({ amount: get("amount"), on: get("occurred_on") || today, count: get("later_count") || "1", total: get("later_total") });
    };
    const onReset = () => setTimeout(read, 0);
    form.addEventListener("input", read);
    form.addEventListener("reset", onReset);
    return () => {
      form.removeEventListener("input", read);
      form.removeEventListener("reset", onReset);
    };
  }, [today]);

  return (
    <div ref={box} className={cn("grid gap-3", className)}>
      <WalletPicker
        wallets={wallets}
        label="Paid from"
        defaultValue={walletId}
        onPick={(v) => {
          setSource(v);
          setDraft((d) => ({ ...d, count: "1", total: "" }));
        }}
        extra={later.lenders.map((l) => ({
          value: LATER_PREFIX + l.id,
          label: l.name,
          detail: l.available == null ? "Pay later" : `${formatPeso(l.available)} credit`,
        }))}
      />
      {lender && <LaterFields key={lender.id} lender={lender} later={later} draft={draft} />}
    </div>
  );
}

function LaterFields({ lender, later, draft }: { lender: PayLaterLender; later: PayLater; draft: Draft }) {
  // Follows the purchase date until it's changed by hand.
  const [picked, setPicked] = useState<string | null>(null);
  const firstDue = picked ?? firstLaterDue(draft.on, lender.dueDay);
  const amount = parsePeso(draft.amount) ?? 0;
  const total = draft.total ? (parsePeso(draft.total) ?? 0) : amount;
  const plan = total > 0 && firstDue ? planInstallments(total, Number(draft.count), "monthly", firstDue) : [];
  const months = plan.map((p) => {
    const month = p.due_date.slice(0, 7);
    return { month, dues: (later.months[month] ?? 0) + p.amount_centavos };
  });
  // The month to warn about: the first one over the salary, or else the first one.
  const over = later.salary > 0 ? months.find((m) => m.dues > later.salary) : undefined;
  const shown = over ?? months[0];

  return (
    <div className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3">
      <Choices name="later_count" label="Months to pay" options={MONTHS} defaultValue="1" className="col-span-2" />
      <Label>
        Total with fees (₱)
        <Input name="later_total" inputMode="decimal" placeholder={amount > 0 ? formatPeso(amount).slice(1) : "Same"} className="tabular" />
      </Label>
      <Label>
        First due date
        <Input name="later_first_due" type="date" required min={draft.on} value={firstDue} onChange={(e) => setPicked(e.target.value)} className="px-2" />
      </Label>
      {shown && (
        <div aria-live="polite" className={cn("col-span-2 grid gap-1 rounded-lg p-2.5 text-sm", over ? "bg-destructive/10 text-destructive" : "bg-muted")}>
          <p className="font-medium">
            {plan.length === 1
              ? `${formatPeso(total)} due ${formatDate(plan[0].due_date, true)}`
              : `${plan.length} payments of about ${formatPeso(plan[0].amount_centavos)}, from ${formatDate(plan[0].due_date, true)}`}
          </p>
          <p>
            {monthLabel(shown.month)} dues become {formatPeso(shown.dues)}
            {over
              ? `, ${formatPeso(over.dues - later.salary)} more than your salary.`
              : later.salary > 0
                ? `, ${Math.round((shown.dues / later.salary) * 100)}% of your salary.`
                : "."}
          </p>
        </div>
      )}
      {lender.available != null && total > lender.available && (
        <p className="col-span-2 text-sm text-destructive">That is more than the {formatPeso(lender.available)} credit left in {lender.name}.</p>
      )}
      <p className="col-span-2 text-xs text-muted-foreground">
        Check the date in the {lender.name} app. Leave the total blank if there is no fee. This adds to your utang and leaves your wallets as they are.
      </p>
    </div>
  );
}
