import Link from "next/link";
import { addDefaultLenders, addLender, createUtang, deleteLender, deleteUtang, setLenderLimit } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { BrandLogo } from "@/components/brand-logo";
import { Choices } from "@/components/choices";
import { Collapsible } from "@/components/collapsible";
import { ConfirmButton } from "@/components/confirm-button";
import { DeleteForm } from "@/components/delete-form";
import { ImageAutofill } from "@/components/image-autofill";
import { LenderCard, UtangCard } from "@/components/lender-account";
import { UtangCheck } from "@/components/loan-check";
import { LogoPicker } from "@/components/logo-picker";
import { FormDialog } from "@/components/modal";
import { PayForm } from "@/components/pay-form";
import { SubmitButton } from "@/components/submit-button";
import { SwipeCard } from "@/components/swipe-card";
import { CARD, Card, Progress } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { DELETE_UTANG_NOTE, RenameUtangForm } from "@/components/utang-forms";
import type { Outlook } from "@/lib/borrow";
import type { availableCredit } from "@/lib/credit";
import { formatDate } from "@/lib/dates";
import { centavosToInput, formatPeso } from "@/lib/money";
import { FREQUENCY_LABEL, type Lender, type Wallet } from "@/lib/types";

export type UtangRow = {
  id: string;
  lender_id: string;
  title: string;
  principal_centavos: number;
  start_date: string;
  first_due_date: string;
  total_payable_centavos: number;
  installment_count: number;
  frequency: keyof typeof FREQUENCY_LABEL;
  status: "active" | "paid_off";
  monthly_bills: boolean;
  lender: { name: string } | null;
  installments: { id: string; seq: number; amount_centavos: number; status: string; due_date: string }[];
};

/** One utang on Payments. A lender with one bill a month has its own kind of card. */
export function UtangItem({ r, wallets, today }: { r: UtangRow; wallets: Wallet[]; today: string }) {
  if (r.monthly_bills) return <LenderCard id={r.id} name={r.lender?.name ?? r.title} bills={r.installments} wallets={wallets} today={today} />;
  const unpaid = r.installments.filter((i) => i.status !== "paid").sort((a, b) => a.due_date.localeCompare(b.due_date));
  const next = unpaid[0];
  return (
    <SwipeCard
      name={r.title}
      fill
      className={CARD}
      start={[
        { label: "Edit", icon: "edit", title: "Rename", body: <RenameUtangForm id={r.id} title={r.title} /> },
        {
          label: "Delete",
          icon: "delete",
          title: `Delete ${r.title}?`,
          body: <DeleteForm action={deleteUtang} id={r.id} button="Delete utang">{DELETE_UTANG_NOTE}</DeleteForm>,
        },
      ]}
      end={
        next && wallets.length > 0
          ? [
              {
                label: "Pay",
                icon: "pay",
                title: `Pay ${r.title}`,
                body: (
                  <div className="grid gap-3">
                    <p className="text-sm text-muted-foreground tabular">
                      {next.seq} of {r.installment_count}, {formatPeso(next.amount_centavos)}, due {formatDate(next.due_date, true)}
                    </p>
                    <PayForm key={next.id} id={next.id} amount={next.amount_centavos} title={r.title} wallets={wallets} />
                  </div>
                ),
              },
            ]
          : []
      }
    >
    <Link href={`/utang/${r.id}`} className="block h-full max-lg:-outline-offset-2">
      <UtangCard
        title={r.title}
        lender={r.lender?.name ?? r.title}
        detail={`${r.lender?.name} · ${FREQUENCY_LABEL[r.frequency]}`}
        unpaid={unpaid}
        paid={r.installments.length - unpaid.length}
        total={r.installment_count}
        today={today}
      />
    </Link>
    </SwipeCard>
  );
}

export function AddUtang({ lenders, owed, outlook, cap, today }: {
  lenders: Lender[];
  /** Lenders with something unpaid. */
  owed: Set<string>;
  outlook: Outlook;
  cap: number;
  today: string;
}) {
  return (
    <FormDialog label="Add utang" primary compact>
      {lenders.length === 0 ? (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            Start with the usual lenders: TikTok, SPayLater, GCash, Maya, JuanHand, BillEase and Mr. Cash. You can remove any you don&apos;t use.
          </p>
          <ActionForm action={addDefaultLenders} success="Lenders added">
            <SubmitButton className="w-full">Add usual lenders</SubmitButton>
          </ActionForm>
        </div>
      ) : (
        <ActionForm action={createUtang} className="grid grid-cols-2 gap-3">
          <ImageAutofill kind="utang" />
          <LogoPicker
            name="lender_id"
            label="Lender"
            placeholder="Choose…"
            options={lenders.map((l) => ({ value: l.id, label: l.name, hidden: owed.has(l.id) }))}
            hiddenLabel="Show lenders I already owe"
            className="col-span-2"
          />
          <Label className="col-span-2">
            What is it for
            <Input name="title" required maxLength={100} placeholder="Earbuds order, GLoan Dec" />
          </Label>
          <Label>
            Borrowed (₱)
            <Input name="principal" inputMode="decimal" required placeholder="3,000.00" className="tabular" />
          </Label>
          <Label>
            Total to pay (₱)
            <Input name="total" inputMode="decimal" required placeholder="3,420.00" className="tabular" />
          </Label>
          <Choices
            name="frequency"
            label="Pay every"
            defaultValue="monthly"
            options={[{ value: "monthly", label: "Month" }, { value: "15d", label: "15 days" }, { value: "30d", label: "30 days" }]}
            className="col-span-2"
          />
          <Label className="col-span-2">
            Installments
            <Input name="count" type="number" inputMode="numeric" min={1} max={120} defaultValue={3} required />
          </Label>
          <Label>
            Borrowed on
            <Input name="start_date" type="date" defaultValue={today} required />
          </Label>
          <Label>
            First due date
            <Input name="first_due_date" type="date" required />
          </Label>
          <p className="col-span-2 text-xs text-muted-foreground">
            Copy what the lender&apos;s app shows. The total is split evenly, and the last installment takes any extra centavos.
          </p>
          <UtangCheck outlook={outlook} cap={cap} today={today} />
          <SubmitButton className="col-span-2">Add utang</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}

/** Below the utang cards, or beside them on a computer: credit limits, what is paid off, and the lenders. */
export function UtangExtras({ lenders, credit, done }: { lenders: Lender[]; credit: ReturnType<typeof availableCredit>; done: UtangRow[] }) {
  return (
    <>
      {lenders.length > 0 && (
        <section id="available" className="grid scroll-mt-4 gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">Available credit</h2>
            {credit.tracked > 0 && <span className="text-sm text-muted-foreground tabular">{formatPeso(credit.available)} left</span>}
          </div>
          {credit.tracked > 0 && (
            <Card className="grid gap-4">
              {credit.rows.map(
                (r) =>
                  r.limit != null && (
                    <div key={r.id} className="grid gap-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                        <span className="flex min-w-0 items-center gap-2 font-medium">
                          <BrandLogo name={r.name} size="sm" />
                          <span className="truncate">{r.name}</span>
                        </span>
                        <span className="tabular">
                          <b>{formatPeso(r.available ?? 0)}</b> <span className="text-muted-foreground">of {formatPeso(r.limit)}</span>
                        </span>
                      </div>
                      <Progress value={r.limit > 0 ? (r.used / r.limit) * 100 : 0} over />
                    </div>
                  ),
              )}
            </Card>
          )}
          <FormDialog label={credit.tracked > 0 ? "Change limits" : "Set your credit limits"} stay edits>
            <p className="mb-3 text-xs text-muted-foreground">
              Enter the limit or loan offer each app shows. Bulsa takes off what you still owe. Leave it blank to skip a lender.
            </p>
            <div className="grid gap-3">
              {lenders.map((l) => (
                <ActionForm key={l.id} action={setLenderLimit} success={`${l.name} limit saved`}>
                  <input type="hidden" name="id" value={l.id} />
                  <Label>
                    <span className="flex items-center gap-2">
                      <BrandLogo name={l.name} size="sm" />
                      {l.name}
                    </span>
                    <span className="flex gap-2">
                      <Input
                        name="limit"
                        inputMode="decimal"
                        placeholder="Limit (₱)"
                        defaultValue={l.credit_limit_centavos != null ? centavosToInput(l.credit_limit_centavos) : ""}
                        className="font-normal tabular"
                        key={String(l.credit_limit_centavos)}
                      />
                      <SubmitButton variant="outline">Save</SubmitButton>
                    </span>
                  </Label>
                </ActionForm>
              ))}
            </div>
          </FormDialog>
        </section>
      )}

      {done.length > 0 && (
        <Collapsible summary={`Paid off (${done.length})`}>
          <ul className="grid gap-2 text-sm">
            {done.map((r) => (
              <li key={r.id}>
                <Link href={`/utang/${r.id}`} className="flex min-h-9 items-center justify-between gap-3 hover:underline">
                  <span className="flex min-w-0 items-center gap-2">
                    <BrandLogo name={r.lender?.name ?? r.title} size="sm" />
                    <span className="truncate">{r.title}</span>
                  </span>
                  <span className="tabular text-muted-foreground">{formatPeso(r.total_payable_centavos)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Collapsible>
      )}

      {lenders.length > 0 && (
        <Collapsible summary={`Lenders (${lenders.length})`}>
          <ul className="mb-4 grid gap-1 text-sm">
            {lenders.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <BrandLogo name={l.name} size="sm" />
                  <span className="truncate">{l.name}</span>
                </span>
                <ActionForm action={deleteLender} success={`${l.name} removed`}>
                  <input type="hidden" name="id" value={l.id} />
                  <ConfirmButton confirm="Tap again" aria-label={`Remove ${l.name}`}>Remove</ConfirmButton>
                </ActionForm>
              </li>
            ))}
          </ul>
          <FormDialog label="Add a lender" variant="link">
            <ActionForm action={addLender} resetOnSuccess success="Lender added" className="grid gap-3">
              <Label>
                Name
                <Input name="name" required maxLength={60} placeholder="Home Credit" />
              </Label>
              <Choices
                name="kind"
                label="Kind"
                defaultValue="bnpl"
                options={[{ value: "bnpl", label: "Pay later" }, { value: "cash_loan", label: "Cash loan" }, { value: "credit_line", label: "Credit line" }]}
              />
              <SubmitButton>Add lender</SubmitButton>
            </ActionForm>
          </FormDialog>
        </Collapsible>
      )}
    </>
  );
}
