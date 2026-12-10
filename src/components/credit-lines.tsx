import { ActionForm } from "@/components/action-form";
import { ImageAutofill } from "@/components/image-autofill";
import { SubmitButton } from "@/components/submit-button";
import { Collapsible } from "@/components/collapsible";
import { Badge, Card, Progress } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { WalletOptions } from "@/components/cash-forms";
import { centavosToInput, formatPeso } from "@/lib/money";
import { formatDate, relativeDue } from "@/lib/dates";
import type { CreditLine, Lender, Wallet } from "@/lib/types";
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

export function CreditLines({
  lines,
  lenders,
  wallets,
  today,
}: {
  lines: CreditLine[];
  lenders: Lender[];
  wallets: Wallet[];
  today: string;
}) {
  const lenderName = new Map(lenders.map((l) => [l.id, l.name]));
  const creditLenders = lenders.filter((l) => l.kind === "credit_line");
  const pickable = creditLenders.length ? creditLenders : lenders;
  const totalOwed = lines.reduce((s, c) => s + c.balance_centavos, 0);

  return (
    <section className="grid gap-2">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">Credit lines</h2>
        {lines.length > 0 && <span className="text-sm text-muted-foreground tabular">{formatPeso(totalOwed)} owed</span>}
      </div>

      {lines.map((c) => {
        const used = c.limit_centavos > 0 ? (c.balance_centavos / c.limit_centavos) * 100 : 0;
        const late = c.min_due_centavos > 0 && c.next_due_date < today;
        return (
          <Card key={c.id} className="grid gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">{c.name}</p>
                <p className="text-xs text-muted-foreground">
                  {lenderName.get(c.lender_id)} · {formatPeso(c.limit_centavos - c.balance_centavos)} available
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold tabular">{formatPeso(c.balance_centavos)}</p>
                {c.min_due_centavos > 0 ? (
                  <Badge tone={late ? "danger" : "default"}>
                    Min {formatPeso(c.min_due_centavos)} · {formatDate(c.next_due_date)} ({relativeDue(c.next_due_date, today)})
                  </Badge>
                ) : (
                  <Badge tone="success">Min due paid</Badge>
                )}
              </div>
            </div>
            <Progress value={used} />
            {wallets.length > 0 && c.balance_centavos > 0 && (
              <ActionForm action={payCreditLine} className="flex gap-2">
                <input type="hidden" name="id" value={c.id} />
                <Input
                  name="amount"
                  inputMode="decimal"
                  aria-label="Amount to pay"
                  defaultValue={centavosToInput(c.min_due_centavos || c.balance_centavos)}
                  className="h-9 w-28 shrink-0 tabular"
                  key={`${c.min_due_centavos}-${c.balance_centavos}`}
                />
                <Select name="wallet_id" aria-label="Pay from" defaultValue={wallets[0].id} className="h-9 min-w-0">
                  <WalletOptions wallets={wallets} />
                </Select>
                <SubmitButton size="sm" className="h-9" pendingText="…">Pay</SubmitButton>
              </ActionForm>
            )}
            <details className="text-sm">
              <summary className="cursor-pointer text-xs text-muted-foreground">Update from new statement</summary>
              <ActionForm action={updateCreditLine} className="mt-3 grid grid-cols-2 gap-3">
                <input type="hidden" name="id" value={c.id} />
                <StatementFields c={c} />
                <SubmitButton className="col-span-2" variant="outline">Save statement</SubmitButton>
              </ActionForm>
              <ActionForm action={deleteCreditLine} className="mt-2">
                <input type="hidden" name="id" value={c.id} />
                <button className="text-xs text-destructive hover:underline">Delete credit line</button>
              </ActionForm>
            </details>
          </Card>
        );
      })}

      <Collapsible summary="Add credit line (GCredit, Maya Credit)">
        {lenders.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add lenders first.</p>
        ) : (
          <ActionForm action={addCreditLine} resetOnSuccess className="grid grid-cols-2 gap-3">
            <ImageAutofill kind="credit_line" />
            <Label>
              Lender
              <Select name="lender_id" required defaultValue={pickable[0]?.id}>
                {pickable.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </Select>
            </Label>
            <Label>
              Name
              <Input name="name" required defaultValue={pickable[0]?.name.replace(/^GCash /, "") ?? ""} />
            </Label>
            <StatementFields />
            <SubmitButton className="col-span-2">Add credit line</SubmitButton>
          </ActionForm>
        )}
      </Collapsible>
    </section>
  );
}
