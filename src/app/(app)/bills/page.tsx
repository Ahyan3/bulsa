import { ActionForm } from "@/components/action-form";
import { BillPayForm } from "@/components/bill-pay-form";
import { BrandLogo } from "@/components/brand-logo";
import { Choices } from "@/components/choices";
import { Collapsible } from "@/components/collapsible";
import { ConfirmButton } from "@/components/confirm-button";
import { FormDialog, PageActions } from "@/components/modal";
import { DeleteForm } from "@/components/delete-form";
import { SubmitButton } from "@/components/submit-button";
import { SwipeCard } from "@/components/swipe-card";
import { CARD, Card, DueBadge, Steps } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { billEnds, billPaymentsLeft, billRepeat, billsInMonth } from "@/lib/bills";
import { formatDate, manilaToday, now } from "@/lib/dates";
import { must } from "@/lib/errors";
import { centavosToInput, formatPeso } from "@/lib/money";
import { LoadedAt } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import type { Bill, Wallet } from "@/lib/types";
import { TAP_TOP } from "@/lib/utils";
import { addBill, deleteBill, undoBillPayment, updateBill } from "../actions";

export const metadata = { title: "Bills" };

type Payment = { id: string; bill_id: string; amount_centavos: number; occurred_on: string; wallet: { name: string } | null };

function BillFields({ b }: { b?: Bill }) {
  const repeats = [1, 3, 12];
  if (b && !repeats.includes(b.interval_months)) repeats.push(b.interval_months);
  return (
    <>
      <Label className="col-span-2">
        Name
        <Input name="name" required maxLength={60} defaultValue={b?.name} placeholder="Netflix, rent, internet" />
      </Label>
      <Label className="col-span-2">
        Amount (₱)
        <Input name="amount" inputMode="decimal" required defaultValue={b ? centavosToInput(b.amount_centavos) : ""} placeholder="1,500.00" className="tabular" />
      </Label>
      <Choices
        name="interval_months"
        label="Pay every"
        defaultValue={String(b?.interval_months ?? 1)}
        options={repeats.map((m) => ({ value: String(m), label: m === 1 ? "Month" : m === 12 ? "Year" : `${m} months` }))}
        className="col-span-2"
      />
      <Label className="col-span-2">
        Next due date
        <Input name="next_due_date" type="date" required defaultValue={b?.next_due_date} />
      </Label>
      <Label>
        How many payments
        <Input name="payments_total" type="number" inputMode="numeric" min={1} max={600} defaultValue={b?.payments_total ?? ""} placeholder="No end" />
      </Label>
      <Label>
        Already paid
        <Input name="payments_made" type="number" inputMode="numeric" min={0} defaultValue={b?.payments_made ?? 0} />
      </Label>
      <p className="col-span-2 text-xs text-muted-foreground">Leave &ldquo;How many payments&rdquo; blank for subscriptions and bills with no end.</p>
    </>
  );
}

function EditBill({ b }: { b: Bill }) {
  return (
    <ActionForm action={updateBill} success="Bill saved" className="grid grid-cols-2 gap-3">
      <input type="hidden" name="id" value={b.id} />
      <input type="hidden" name="old_due_date" value={b.next_due_date} />
      <BillFields key={`${b.next_due_date}-${b.payments_made}`} b={b} />
      <SubmitButton className="col-span-2">Save</SubmitButton>
    </ActionForm>
  );
}

function PaymentList({ payments }: { payments: Payment[] }) {
  return (
    <ul className="divide-y divide-border text-sm">
      {payments.map((p, n) => (
        <li key={p.id} className="flex min-h-12 items-center justify-between gap-3 py-1">
          <span className="min-w-0">
            <span className="block tabular">{formatDate(p.occurred_on, true)}</span>
            <span className="block truncate text-xs text-muted-foreground">{p.wallet ? `From ${p.wallet.name}` : "Not from a wallet"}</span>
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="font-medium tabular">{formatPeso(p.amount_centavos)}</span>
            {/* Undone in order, latest first. */}
            {n === 0 && (
              <ActionForm action={undoBillPayment} success="Payment undone">
                <input type="hidden" name="transaction_id" value={p.id} />
                <ConfirmButton confirm="Tap again">Undo</ConfirmButton>
              </ActionForm>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Edit, past payments and delete, for one bill. On phones it opens by tapping the bill. */
function BillDialog({ b, payments }: { b: Bill; payments: Payment[] }) {
  return (
    <FormDialog label="Edit or see payments" title={b.name} variant="link" className={TAP_TOP}>
      <EditBill b={b} />
      {payments.length > 0 && (
        <section className="mt-5">
          <h3 className="text-sm font-semibold">Payments</h3>
          <PaymentList payments={payments} />
        </section>
      )}
      <ActionForm action={deleteBill} success={`${b.name} deleted`} className="mt-4 border-t border-border pt-3">
        <input type="hidden" name="id" value={b.id} />
        <ConfirmButton confirm="Tap again to delete">Delete bill</ConfirmButton>
        <p className="text-xs text-muted-foreground">Past payments stay in Activity.</p>
      </ActionForm>
    </FormDialog>
  );
}

/** On phones: swipe right to edit or delete, left for past payments. */
function BillSwipe({ b, payments, className, children }: { b: Bill; payments: Payment[]; className?: string; children: React.ReactNode }) {
  return (
    <SwipeCard
      name={b.name}
      className={className}
      start={[
        { label: "Edit", icon: "edit", title: `Edit ${b.name}`, body: <EditBill b={b} /> },
        {
          label: "Delete",
          icon: "delete",
          title: `Delete ${b.name}?`,
          body: (
            <DeleteForm action={deleteBill} id={b.id} success={`${b.name} deleted`} button="Delete bill">
              It leaves Bills, Safe to spend and your next dues. Past payments stay in Activity.
            </DeleteForm>
          ),
        },
      ]}
      end={[
        {
          label: "Payments",
          icon: "history",
          title: `${b.name} payments`,
          view: true,
          body: payments.length > 0 ? <PaymentList payments={payments} /> : <p className="text-sm text-muted-foreground">No payments logged yet. Each one you mark as paid shows up here.</p>,
        },
      ]}
    >
      {children}
    </SwipeCard>
  );
}

export default async function BillsPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [billRes, payRes, walletRes] = await Promise.all([
    supabase
      .from("bills")
      .select("id,name,amount_centavos,interval_months,due_day,next_due_date,payments_total,payments_made")
      .order("next_due_date"),
    supabase
      .from("transactions")
      .select("id,bill_id,amount_centavos,occurred_on,wallet:wallets!transactions_wallet_id_fkey(name)")
      .not("bill_id", "is", null)
      .order("created_at", { ascending: false })
      .order("bill_due_date", { ascending: false }),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
  ]);
  const bills = (must(billRes) ?? []) as Bill[];
  const wallets = (must(walletRes) ?? []) as Wallet[];
  const payments = new Map<string, Payment[]>();
  for (const p of (must(payRes) ?? []) as unknown as Payment[]) payments.set(p.bill_id, [...(payments.get(p.bill_id) ?? []), p]);

  const active = bills.filter((b) => billPaymentsLeft(b) !== 0);
  const done = bills.filter((b) => billPaymentsLeft(b) === 0);
  const month = billsInMonth(active, today.slice(0, 7));

  return (
    <div className="relative grid gap-4 lg:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] lg:items-start">
      <LoadedAt at={now()} />
      <header className="lg:col-span-full lg:mb-2">
        <h1 className="text-2xl font-bold tracking-tight">Bills</h1>
        <p className="text-sm text-muted-foreground tabular">
          {active.length === 0
            ? "Subscriptions, rent and other things you pay on repeat."
            : month > 0
              ? `${formatPeso(month)} still due this month`
              : "Nothing more due this month"}
        </p>
      </header>

      <PageActions>
      <FormDialog label="Add bill" primary>
        <ActionForm action={addBill} resetOnSuccess className="grid grid-cols-2 gap-3">
          <BillFields />
          <SubmitButton className="col-span-2">Add bill</SubmitButton>
        </ActionForm>
      </FormDialog>
      </PageActions>

      {active.length === 0 && (
        <Card className="text-sm text-muted-foreground lg:col-span-full">
          {done.length > 0 ? "Every bill is finished. Nice." : "No bills yet. Open Add bill to log one. It will count in Safe to spend and Next dues."}
        </Card>
      )}
      {active.map((b) => {
        const ends = billEnds(b);
        const left = billPaymentsLeft(b);
        return (
          <BillSwipe key={b.id} b={b} payments={payments.get(b.id) ?? []} className={CARD}>
          <Card className="grid gap-3">
            <div className="flex items-center gap-3">
              <BrandLogo name={b.name} />
              <div className="grid min-w-0 flex-1 gap-1">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="truncate font-medium">{b.name}</h2>
                  <p className="font-semibold tabular">{formatPeso(b.amount_centavos)}</p>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <p className="truncate text-xs text-muted-foreground">{billRepeat(b.interval_months)}</p>
                  <DueBadge date={b.next_due_date} today={today} />
                </div>
              </div>
            </div>
            {b.payments_total != null && left != null && ends && (
              <div className="grid gap-1.5">
                <Steps paid={b.payments_made} total={b.payments_total} />
                <p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground tabular">
                  <span>{b.payments_made} of {b.payments_total} paid · {formatPeso(left * b.amount_centavos)} left</span>
                  <span>Ends {formatDate(ends, true)}</span>
                </p>
              </div>
            )}
            <BillPayForm bill={b} wallets={wallets} />
            <BillDialog b={b} payments={payments.get(b.id) ?? []} />
          </Card>
          </BillSwipe>
        );
      })}

      {done.length > 0 && (
        <Collapsible summary={`Finished (${done.length})`} className="lg:col-span-full">
          <ul className="-mx-4 grid text-sm lg:mx-0 lg:gap-3">
            {done.map((b) => (
              <li key={b.id}>
                <BillSwipe b={b} payments={payments.get(b.id) ?? []}>
                <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 px-4 lg:min-h-0 lg:px-0">
                <span className="flex min-w-0 items-center gap-2">
                  <BrandLogo name={b.name} size="sm" />
                  <span className="truncate">{b.name}</span>
                </span>
                <BillDialog b={b} payments={payments.get(b.id) ?? []} />
                </div>
                </BillSwipe>
              </li>
            ))}
          </ul>
        </Collapsible>
      )}
    </div>
  );
}
