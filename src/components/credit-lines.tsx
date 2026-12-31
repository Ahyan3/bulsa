import { ActionForm } from "@/components/action-form";
import { ImageAutofill } from "@/components/image-autofill";
import { BrandLogo } from "@/components/brand-logo";
import { LogoPicker } from "@/components/logo-picker";
import { ConfirmButton } from "@/components/confirm-button";
import { SubmitButton } from "@/components/submit-button";
import { FormDialog } from "@/components/modal";
import { DeleteForm } from "@/components/delete-form";
import { NoWallets, PayRowNote } from "@/components/pay-row";
import { SwipeCard } from "@/components/swipe-card";
import { Badge, CARD, Card, DueBadge, Progress } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { WalletPicker } from "@/components/wallet-picker";
import { centavosToInput, formatPeso } from "@/lib/money";
import type { CreditLine, Lender, Wallet } from "@/lib/types";
import { TAP_TOP } from "@/lib/utils";
import { addCreditLine, deleteCreditLine, payCreditLine, updateCreditLine } from "@/app/(app)/actions";

function StatementFields({ c }: { c?: CreditLine }) {
  return (
    <>
      <Label>
        Credit limit (₱)
        <Input name="limit" inputMode="decimal" required defaultValue={c ? centavosToInput(c.limit_centavos) : ""} placeholder="10,000.00" className="tabular" />
      </Label>
      <Label>
        Balance owed (₱)
        <Input name="balance" inputMode="decimal" required defaultValue={c ? centavosToInput(c.balance_centavos) : ""} placeholder="3,200.00" className="tabular" />
      </Label>
      <Label>
        Minimum due (₱)
        <Input name="min_due" inputMode="decimal" required defaultValue={c ? centavosToInput(c.min_due_centavos) : "0.00"} className="tabular" />
      </Label>
      <Label>
        Due day of month
        <Input name="due_day" type="number" min={1} max={31} required defaultValue={c?.due_day ?? 15} />
      </Label>
      <Label className="col-span-2">
        Next due date
        <Input name="next_due_date" type="date" required defaultValue={c?.next_due_date} />
      </Label>
    </>
  );
}

function StatementForm({ c }: { c: CreditLine }) {
  return (
    <ActionForm action={updateCreditLine} success="Statement saved" className="grid grid-cols-2 gap-3">
      <input type="hidden" name="id" value={c.id} />
      {/* Fresh fields after a payment, so an earlier typed balance can't be saved over it. */}
      <StatementFields key={`${c.balance_centavos}-${c.min_due_centavos}-${c.next_due_date}`} c={c} />
      <SubmitButton className="col-span-2" variant="outline">Save statement</SubmitButton>
    </ActionForm>
  );
}

/** `amount`: what the field starts with. */
function PayLineForm({ c, wallets, amount }: { c: CreditLine; wallets: Wallet[]; amount: number }) {
  return (
    <ActionForm action={payCreditLine} success={`${c.name} payment saved`} className="relative flex flex-wrap gap-2">
      <input type="hidden" name="id" value={c.id} />
      <Input name="amount" inputMode="decimal" aria-label="Amount to pay" defaultValue={centavosToInput(amount)} className="w-28 shrink-0 tabular" key={amount} />
      <WalletPicker wallets={wallets} label="Pay from" hideLabel need={amount} className="contents" />
      <SubmitButton pendingText="…">Pay</SubmitButton>
    </ActionForm>
  );
}

export function CreditLines({
  lines,
  lenders,
  owed,
  wallets,
  today,
}: {
  lines: CreditLine[];
  lenders: Lender[];
  /** Lenders with something unpaid. */
  owed: Set<string>;
  wallets: Wallet[];
  today: string;
}) {
  const lenderName = new Map(lenders.map((l) => [l.id, l.name]));
  const creditLenders = lenders.filter((l) => l.kind === "credit_line");
  const pickable = creditLenders.length ? creditLenders : lenders;
  const used = new Set([...owed, ...lines.map((c) => c.lender_id)]);
  const totalOwed = lines.reduce((s, c) => s + c.balance_centavos, 0);

  return (
    <section id="credit-lines" className="grid scroll-mt-4 gap-2">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">Credit lines</h2>
        {lines.length > 0 && <span className="text-sm text-muted-foreground tabular">{formatPeso(totalOwed)} owed</span>}
      </div>

      {lines.map((c) => {
        const used = c.limit_centavos > 0 ? (c.balance_centavos / c.limit_centavos) * 100 : 0;
        return (
          <SwipeCard
            key={c.id}
            name={c.name}
            className={CARD}
            start={[
              { label: "Edit", icon: "edit", title: `Update ${c.name}`, body: <StatementForm c={c} /> },
              {
                label: "Delete",
                icon: "delete",
                title: `Delete ${c.name}?`,
                body: (
                  <DeleteForm action={deleteCreditLine} id={c.id} success="Credit line deleted" button="Delete credit line">
                    Its {formatPeso(c.balance_centavos)} balance leaves your utang. Past payments stay in Activity.
                  </DeleteForm>
                ),
              },
            ]}
            end={
              wallets.length > 0 && c.balance_centavos > 0
                ? [{ label: "Pay all", icon: "pay", title: `Pay all of ${c.name}`, body: <PayLineForm c={c} wallets={wallets} amount={c.balance_centavos} /> }]
                : []
            }
          >
          <Card className="grid gap-3">
            <div className="flex items-start gap-3">
              <BrandLogo name={lenderName.get(c.lender_id) ?? c.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.name}</p>
                <p className="text-xs text-muted-foreground">
                  {lenderName.get(c.lender_id)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-semibold tabular">{formatPeso(c.balance_centavos)}</p>
                <p className="text-xs text-muted-foreground tabular">{formatPeso(Math.max(c.limit_centavos - c.balance_centavos, 0))} available</p>
              </div>
            </div>
            <Progress value={used} />
            <div className="flex min-h-6 items-center justify-between gap-3 text-sm">
              {c.min_due_centavos > 0 ? (
                <>
                  <span className="truncate tabular">Minimum {formatPeso(c.min_due_centavos)}</span>
                  <DueBadge date={c.next_due_date} today={today} />
                </>
              ) : (
                <Badge tone="success">{c.balance_centavos > 0 ? "Minimum paid" : "Nothing owed"}</Badge>
              )}
            </div>
            {c.balance_centavos === 0 ? (
              <PayRowNote>Nothing to pay</PayRowNote>
            ) : wallets.length === 0 ? (
              <NoWallets />
            ) : (
              <PayLineForm c={c} wallets={wallets} amount={c.min_due_centavos || c.balance_centavos} />
            )}
            <FormDialog label="Update or delete" title={c.name} variant="link" className={TAP_TOP}>
              <StatementForm c={c} />
              <ActionForm action={deleteCreditLine} success="Credit line deleted" className="mt-2">
                <input type="hidden" name="id" value={c.id} />
                <ConfirmButton confirm="Tap again to delete">Delete credit line</ConfirmButton>
              </ActionForm>
            </FormDialog>
          </Card>
          </SwipeCard>
        );
      })}

      <FormDialog label="Add credit line (GCredit, Maya Credit)">
        {lenders.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add your lenders first, under Add utang.</p>
        ) : (
          <ActionForm action={addCreditLine} resetOnSuccess success="Credit line added" className="grid grid-cols-2 gap-3">
            <ImageAutofill kind="credit_line" />
            <LogoPicker
              name="lender_id"
              label="Lender"
              placeholder="Choose…"
              options={pickable.map((l) => ({ value: l.id, label: l.name, hidden: used.has(l.id) }))}
              hiddenLabel="Show lenders I already use"
              className="col-span-2"
            />
            <Label className="col-span-2">
              Name
              <Input name="name" maxLength={60} placeholder="Same as lender" />
            </Label>
            <StatementFields />
            <SubmitButton className="col-span-2">Add credit line</SubmitButton>
          </ActionForm>
        )}
      </FormDialog>
    </section>
  );
}
