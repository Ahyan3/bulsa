import Link from "next/link";
import { deleteUtang, removePurchase, saveBills, unpayInstallment } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { BrandLogo } from "@/components/brand-logo";
import { DeleteForm } from "@/components/delete-form";
import { ConfirmButton } from "@/components/confirm-button";
import { LoadedAt } from "@/components/connection";
import { Collapsible } from "@/components/collapsible";
import { RelativeDue } from "@/components/due-badge";
import { FormDialog, PageActions } from "@/components/modal";
import { LateFeeForm, LateFeeNote } from "@/components/late-fee";
import { PayForm } from "@/components/pay-form";
import { LoanForm, PurchaseForm } from "@/components/paid-from";
import { SubmitButton } from "@/components/submit-button";
import { SwipeCard } from "@/components/swipe-card";
import { Badge, CARD, Card, DueBadge, Steps } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { addDays, formatDate, now } from "@/lib/dates";
import { centavosToInput, formatPeso } from "@/lib/money";
import { isPayLater, monthEnd, type PayLater } from "@/lib/paylater";
import type { Installment, Purchase, Wallet } from "@/lib/types";
import { plural } from "@/lib/utils";

type UnpaidBill = BillRow & { id: string };
type BillRow = { due_date: string; amount_centavos: number; status: string };
const byDate = (a: BillRow, b: BillRow) => a.due_date.localeCompare(b.due_date);
const deleteNote = (name: string) =>
  `Removes every ${name} bill and ${isPayLater(name) ? "purchase" : "loan"}. What you logged and past payments stay in Activity, and wallet balances stay as they are.`;
const sum = (rows: BillRow[]) => rows.reduce((s, i) => s + i.amount_centavos, 0);

/** A lender in the Utang list: what each coming month asks for, like the lender's own app. */
export function LenderCard({ id, name, bills, wallets, today }: { id: string; name: string; bills: UnpaidBill[]; wallets: Wallet[]; today: string }) {
  const unpaid = bills.filter((b) => b.status !== "paid").sort(byDate);
  const next = unpaid[0];
  return (
    <SwipeCard
      name={name}
      className={CARD}
      start={[
        { label: "Edit", icon: "edit", title: `Edit ${name} bills`, body: <EditBillsForm utangId={id} bills={unpaid} /> },
        { label: "Delete", icon: "delete", title: `Delete all ${name} bills?`, body: <DeleteForm action={deleteUtang} id={id} button="Delete all bills">{deleteNote(name)}</DeleteForm> },
      ]}
      end={
        next && wallets.length > 0
          ? [
              {
                label: "Pay",
                icon: "pay",
                title: `Pay ${name}`,
                body: (
                  <div className="grid gap-3">
                    <p className="text-sm text-muted-foreground tabular">
                      {formatPeso(next.amount_centavos)}, due {formatDate(next.due_date, true)}
                    </p>
                    <PayForm key={next.id} id={next.id} amount={next.amount_centavos} title={name} wallets={wallets} />
                  </div>
                ),
              },
            ]
          : []
      }
    >
    <Link href={`/utang/${id}`} className="block max-lg:-outline-offset-2">
      <Card className="grid gap-3 hover:bg-muted/40">
        <div className="flex items-center gap-3">
          <BrandLogo name={name} />
          <div className="grid min-w-0 flex-1 gap-1">
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate font-medium">{name}</p>
              <p className="font-semibold tabular">{formatPeso(sum(unpaid))}</p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-xs text-muted-foreground">{plural(unpaid.length, "monthly bill")}</p>
              {next && <DueBadge date={next.due_date} today={today} />}
            </div>
          </div>
        </div>
        {!isPayLater(name) && <PaidSteps paid={bills.length - unpaid.length} total={bills.length} />}
        <ul className="grid gap-1 border-t border-border pt-2 text-sm">
          {unpaid.slice(0, 3).map((b, n) => (
            <li key={n} className="flex justify-between gap-3">
              <span className="text-muted-foreground">{formatDate(b.due_date)}</span>
              <span className="tabular">{formatPeso(b.amount_centavos)}</span>
            </li>
          ))}
          {unpaid.length > 3 && <li className="text-xs text-muted-foreground">and {unpaid.length - 3} more</li>}
        </ul>
      </Card>
    </Link>
    </SwipeCard>
  );
}

/** Loans end, so how far along they are is worth showing. Pay-later bills keep coming. */
function PaidSteps({ paid, total }: { paid: number; total: number }) {
  return (
    <div className="grid gap-1.5">
      <Steps paid={paid} total={total} />
      <p className="text-xs text-muted-foreground">{paid} of {total} paid</p>
    </div>
  );
}

/** Every unpaid bill in one form, so matching the lender's app is one save. */
function EditBillsForm({ utangId, bills }: { utangId: string; bills: UnpaidBill[] }) {
  return (
    <ActionForm action={saveBills} success="Bills saved" className="grid gap-3">
      <input type="hidden" name="utang_id" value={utangId} />
      <p className="text-xs text-muted-foreground">Copy each month from the app. Enter 0 to remove a month.</p>
      {bills.map((b) => (
        <fieldset key={`${b.id}-${b.amount_centavos}-${b.due_date}`} className="grid grid-cols-2 gap-3">
          <input type="hidden" name="bill_id" value={b.id} />
          <input type="hidden" name="was" value={b.amount_centavos} />
          <Label>
            Due date
            <Input name="due_date" type="date" required min={`${b.due_date.slice(0, 7)}-01`} max={monthEnd(b.due_date)} defaultValue={b.due_date} className="px-2" />
          </Label>
          <Label>
            Amount (₱)
            <Input name="amount" inputMode="decimal" required defaultValue={centavosToInput(b.amount_centavos)} className="tabular" />
          </Label>
        </fieldset>
      ))}
      <SubmitButton>Save bills</SubmitButton>
    </ActionForm>
  );
}

export function LenderPage({ id, lender, items, purchases, wallets, walletName, later, today }: {
  id: string;
  lender: { id: string; name: string };
  items: Installment[];
  purchases: Purchase[];
  wallets: Wallet[];
  walletName: Map<string, string>;
  later: PayLater;
  today: string;
}) {
  const unpaid = items.filter((i) => i.status !== "paid").sort(byDate);
  const paid = items.filter((i) => i.status === "paid").sort(byDate).reverse();
  const option = later.lenders.find((l) => l.id === lender.id);
  const loans = !isPayLater(lender.name);
  return (
    <div className="relative grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
      <LoadedAt at={now()} />
      <Link href="/utang" className="flex min-h-9 w-fit items-center text-sm font-medium text-primary hover:underline lg:col-span-2 lg:-mb-4">← Utang</Link>
      <header className="flex items-center gap-3 lg:col-span-2">
        <BrandLogo name={lender.name} size="lg" />
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold tracking-tight">{lender.name}</h1>
          <p className="text-sm text-muted-foreground">One bill a month</p>
        </div>
      </header>

      <Card className="grid gap-2 lg:sticky lg:top-8 lg:col-start-2 lg:row-start-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">Left to pay</p>
            <p className="text-3xl font-bold tabular">{formatPeso(sum(unpaid))}</p>
          </div>
          {unpaid.length === 0 && <Badge tone="success">All paid</Badge>}
        </div>
        <p className="text-xs text-muted-foreground tabular">
          {plural(unpaid.length, "bill")} to pay{option?.available != null && ` · ${formatPeso(option.available)} credit left`}
        </p>
        {loans && <PaidSteps paid={paid.length} total={items.length} />}
      </Card>

      <PageActions>
        {option && (
          <FormDialog label={loans ? "Add loan" : "Add purchase"} primary>
            {loans ? <LoanForm lender={option} later={later} wallets={wallets} today={today} /> : <PurchaseForm lender={option} later={later} today={today} />}
          </FormDialog>
        )}
        {unpaid.length > 0 && (
          <FormDialog label="Edit bills" edits>
            <EditBillsForm utangId={id} bills={unpaid} />
          </FormDialog>
        )}
      </PageActions>

      <div className="grid gap-4 lg:col-start-1 lg:row-start-3 lg:gap-6">
        <section className="grid gap-2 lg:gap-3 xl:grid-cols-2 xl:items-start">
          <h2 className="font-semibold xl:col-span-2">Bills</h2>
          {unpaid.length === 0 && <Card className="text-sm text-muted-foreground xl:col-span-2">Nothing to pay. A new {loans ? "loan" : "purchase"} starts the next bill.</Card>}
          {unpaid.map((b, n) => (
            <Card key={b.id} className="grid gap-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{formatDate(b.due_date, true)}</p>
                  <Badge tone={b.due_date < today ? "danger" : b.due_date <= addDays(today, 3) ? "warn" : "default"}>
                    <RelativeDue date={b.due_date} today={today} />
                  </Badge>
                </div>
                <p className="font-semibold tabular">{formatPeso(b.amount_centavos)}</p>
              </div>
              <LateFeeNote due={b} />
              {wallets.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  <Link href="/wallets" className="text-primary underline">Add a wallet</Link> to record payments.
                </p>
              ) : n === 0 || b.due_date <= today ? (
                <PayForm id={b.id} amount={b.amount_centavos} title={lender.name} wallets={wallets} />
              ) : (
                <details>
                  <summary className="-mb-2 flex min-h-9 cursor-pointer items-center text-sm font-medium text-primary">Pay early</summary>
                  <div className="mt-3">
                    <PayForm id={b.id} amount={b.amount_centavos} title={lender.name} wallets={wallets} />
                  </div>
                </details>
              )}
              <LateFeeForm due={b} today={today} />
            </Card>
          ))}
        </section>

        {purchases.length > 0 && (
          <section className="grid gap-2">
            <h2 className="font-semibold">{loans ? "Loans" : "Purchases"}</h2>
            <Card className="divide-y divide-border py-0">
              {purchases.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.title}</p>
                    <p className="text-xs text-muted-foreground tabular">
                      {formatPeso(p.total_centavos)} over {plural(p.months, "month")}, from {formatDate(p.first_due_date)}
                    </p>
                    {loans && (
                      <p className="text-xs text-muted-foreground tabular">
                        Got {formatPeso(p.amount_centavos)}, {formatPeso(p.total_centavos - p.amount_centavos)} fees and interest
                      </p>
                    )}
                  </div>
                  <ActionForm action={removePurchase} success={`${p.title} taken off your bills`}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="utang_id" value={id} />
                    <ConfirmButton confirm="Tap again" aria-label={`Remove ${p.title}`}>Remove</ConfirmButton>
                  </ActionForm>
                </div>
              ))}
            </Card>
          </section>
        )}

        {paid.length > 0 && (
          <Collapsible summary={`Paid (${paid.length})`}>
            <ul className="grid gap-3 text-sm">
              {paid.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-medium">{formatDate(b.due_date, true)}</span>
                    <span className="block truncate text-xs text-muted-foreground tabular">
                      {formatPeso(b.amount_centavos)}
                      {b.paid_from_wallet_id ? ` from ${walletName.get(b.paid_from_wallet_id) ?? "a hidden wallet"}` : ""}
                    </span>
                    <LateFeeNote due={b} />
                  </span>
                  <ActionForm action={unpayInstallment} success="Payment undone. Balance put back.">
                    <input type="hidden" name="installment_id" value={b.id} />
                    <ConfirmButton confirm="Tap again to undo">Undo payment</ConfirmButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </Collapsible>
        )}

        <FormDialog label="Delete all bills" variant="link">
          <ActionForm action={deleteUtang} className="grid gap-2">
            <input type="hidden" name="id" value={id} />
            <p className="text-sm text-muted-foreground">
              {deleteNote(lender.name)}
            </p>
            <ConfirmButton confirm="Tap again to delete for good" className="min-h-11 justify-center border border-border text-destructive">Delete all bills</ConfirmButton>
          </ActionForm>
        </FormDialog>
      </div>
    </div>
  );
}
