"use client";

import { useEffect, useRef, useState } from "react";
import { addLoan, addPurchase } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { Choices } from "@/components/choices";
import { LoanCheck, LoanImpact, planDates } from "@/components/loan-check";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";
import { WalletPicker } from "@/components/wallet-picker";
import { monthLabel, salaryIn } from "@/lib/budget";
import { checkLoan } from "@/lib/borrow";
import { formatPeso, parsePeso } from "@/lib/money";
import { firstLaterDue, LATER_PREFIX, type PayLater, type PayLaterLender } from "@/lib/paylater";
import { planInstallments } from "@/lib/schedule";
import type { Wallet } from "@/lib/types";
import { cn } from "@/lib/utils";

const MONTHS = [1, 2, 3, 6, 12].map((n) => ({ value: String(n), label: String(n) }));

type Draft = { amount: string; on: string; count: string; total: string };

/** What is typed so far in the form around `box`. */
function useDraft(box: React.RefObject<HTMLElement | null>, today: string) {
  const [draft, setDraft] = useState<Draft>({ amount: "", on: today, count: "1", total: "" });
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
  }, [box, today]);

  return [draft, setDraft] as const;
}

/** "Paid from" when logging spending: a wallet, or a pay-later app that adds the purchase to its monthly bills. */
export function PaidFrom({ wallets, later, today, walletId, className }: { wallets: Wallet[]; later: PayLater; today: string; walletId?: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState("");
  const [draft, setDraft] = useDraft(box, today);
  const lender = later.lenders.find((l) => LATER_PREFIX + l.id === source);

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
      {lender && <LaterFields key={lender.id} lender={lender} later={later} draft={draft} today={today} />}
    </div>
  );
}

function LaterFields({ lender, later, draft, today, loan }: { lender: PayLaterLender; later: PayLater; draft: Draft; today: string; loan?: boolean }) {
  // Follows the purchase date until it's changed by hand.
  const [picked, setPicked] = useState<string | null>(null);
  const firstDue = picked ?? firstLaterDue(draft.on, lender.dueDay);
  const amount = parsePeso(draft.amount) ?? 0;
  const total = draft.total ? (parsePeso(draft.total) ?? 0) : amount;
  const plan = total > 0 && firstDue ? planInstallments(total, Math.min(Math.max(Math.trunc(Number(draft.count)) || 1, 1), 120), "monthly", firstDue) : [];
  const months = plan.map((p) => {
    const month = p.due_date.slice(0, 7);
    return { month, dues: (later.months[month] ?? 0) + p.amount_centavos };
  });
  // The month to warn about: the first one over the salary, or else the first one.
  const over = later.outlook.salary > 0 ? months.find((m) => m.dues > salaryIn(m.month, later.outlook.salary, later.outlook.change)) : undefined;
  const shown = over ?? months[0];
  // How low the wallets go says more than the salary does, so with that known, this part is only the numbers.
  const { impact } = checkLoan(later.outlook, planDates(plan), 0, today);
  const salary = shown ? salaryIn(shown.month, later.outlook.salary, later.outlook.change) : later.outlook.salary;

  return (
    <div className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3">
      {loan ? (
        <Label className="col-span-2">
          Months to pay
          <Input name="later_count" type="number" inputMode="numeric" min={1} max={120} required defaultValue={1} />
        </Label>
      ) : (
        <Choices name="later_count" label="Months to pay" options={MONTHS} defaultValue="1" className="col-span-2" />
      )}
      <Label>
        {loan ? "Total to pay back (₱)" : "Total with fees (₱)"}
        <Input name="later_total" inputMode="decimal" placeholder={amount > 0 ? formatPeso(amount).slice(1) : "Same"} className="tabular" />
      </Label>
      <Label>
        First due date
        <Input name="later_first_due" type="date" required min={draft.on} value={firstDue} onChange={(e) => setPicked(e.target.value)} className="px-2" />
      </Label>
      {shown && (
        <div aria-live="polite" className={cn("col-span-2 grid gap-1 rounded-lg p-2.5 text-sm", over && !impact ? "bg-destructive/10 text-destructive" : "bg-muted")}>
          <p className="font-medium">Your {lender.name} bills become</p>
          <ul className="grid gap-0.5">
            {plan.slice(0, 3).map((p) => {
              const bill = lender.bills[p.due_date.slice(0, 7)] ?? 0;
              return (
                <li key={p.seq} className="flex flex-wrap justify-between gap-x-3 tabular">
                  <span>{monthLabel(p.due_date.slice(0, 7))}</span>
                  <span>
                    <b>{formatPeso(bill + p.amount_centavos)}</b> (+{formatPeso(p.amount_centavos)})
                  </span>
                </li>
              );
            })}
            {plan.length > 3 && <li>and {plan.length - 3} more, until {monthLabel(plan[plan.length - 1].due_date.slice(0, 7))}</li>}
          </ul>
          <p>
            Everything due in {monthLabel(shown.month)}: {formatPeso(shown.dues)}
            {over
              ? `, ${formatPeso(over.dues - salary)} more than your salary.`
              : salary > 0
                ? `, ${Math.round((shown.dues / salary) * 100)}% of your salary.`
                : "."}
          </p>
        </div>
      )}
      {loan ? (
        <LoanCheck outlook={later.outlook} plan={plan} cap={later.cap} today={today} />
      ) : (
        impact && (
          <div aria-live="polite" className="col-span-2">
            <LoanImpact impact={impact} />
          </div>
        )
      )}
      {lender.available != null && total > lender.available && (
        <p className="col-span-2 text-sm text-destructive">That is more than the {formatPeso(lender.available)} credit left in {lender.name}.</p>
      )}
      <p className="col-span-2 text-xs text-muted-foreground">
        Check the date in the {lender.name} app. Leave the total blank if there is no {loan ? "interest or fee" : "fee"}. If a bill comes out different, use Edit bills.
        {loan ? " A month that already has a bill keeps the earlier due date." : " Your wallets stay as they are."}
      </p>
    </div>
  );
}

/** Add something bought to a pay-later lender's monthly bills, from its Utang page. */
export function PurchaseForm({ lender, later, today }: { lender: PayLaterLender; later: PayLater; today: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [draft] = useDraft(box, today);
  return (
    <ActionForm action={addPurchase} resetOnSuccess>
      <div ref={box} className="grid grid-cols-2 gap-3">
        <input type="hidden" name="lender_id" value={lender.id} />
        <Label className="col-span-2">
          What did you buy
          <Input name="note" required maxLength={100} placeholder="Earbuds" />
        </Label>
        <Label>
          Amount (₱)
          <Input name="amount" inputMode="decimal" required placeholder="1,500.00" className="tabular" />
        </Label>
        <Label>
          Bought on
          <Input name="occurred_on" type="date" required defaultValue={today} max={today} className="px-2" />
        </Label>
        <div className="col-span-2">
          <LaterFields lender={lender} later={later} draft={draft} today={today} />
        </div>
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="checkbox" name="log" defaultChecked className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
          Also log it as spending
        </label>
        <SubmitButton className="col-span-2">Add to bills</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Add a loan to a lender's monthly bills, from its Utang page. */
export function LoanForm({ lender, later, wallets, today }: { lender: PayLaterLender; later: PayLater; wallets: Wallet[]; today: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [draft] = useDraft(box, today);
  return (
    <ActionForm action={addLoan} resetOnSuccess>
      <div ref={box} className="grid grid-cols-2 gap-3">
        <input type="hidden" name="lender_id" value={lender.id} />
        <Label>
          You received (₱)
          <Input name="amount" inputMode="decimal" required placeholder="5,000.00" className="tabular" />
        </Label>
        <Label>
          Borrowed on
          <Input name="occurred_on" type="date" required defaultValue={today} max={today} className="px-2" />
        </Label>
        <WalletPicker wallets={wallets} label="Where did the money go" placeholder="Choose…" none="Don't change a wallet" className="col-span-2" />
        <div className="col-span-2">
          <LaterFields lender={lender} later={later} draft={draft} today={today} loan />
        </div>
        <Label className="col-span-2">
          What is it for
          <Input name="note" maxLength={100} placeholder="Optional" />
        </Label>
        <SubmitButton className="col-span-2">Add to bills</SubmitButton>
      </div>
    </ActionForm>
  );
}
