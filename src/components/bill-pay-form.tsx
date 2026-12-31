import { payBill } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { AmountButton } from "@/components/amount-button";
import { PAY_ROW } from "@/components/pay-row";
import { WalletPicker } from "@/components/wallet-picker";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";
import { manilaToday } from "@/lib/dates";
import { centavosToInput, formatPeso } from "@/lib/money";
import type { Bill, Wallet } from "@/lib/types";
import { plural } from "@/lib/utils";

/** Pick a wallet and mark a bill's next due paid, today, for its usual amount. `BillAmount` is for any other. */
export function BillPayForm({ bill, wallets }: { bill: Bill; wallets: Wallet[] }) {
  return (
    <ActionForm action={payBill} success={`${bill.name} paid`} className={PAY_ROW}>
      <input type="hidden" name="id" value={bill.id} />
      <input type="hidden" name="due_date" value={bill.next_due_date} />
      <input type="hidden" name="amount" value={centavosToInput(bill.amount_centavos)} />
      <WalletPicker wallets={wallets} label="Pay from" hideLabel need={bill.amount_centavos} none="Not from a wallet" className="min-w-0 flex-1" />
      <SubmitButton pendingText="Paying…" className="shrink-0">Mark paid</SubmitButton>
    </ActionForm>
  );
}

/**
 * A bill's amount on its card. Tapping it pays a different amount this time, for bills that aren't the same every time.
 * One by the day also asks when, because the next due counts from then.
 */
export function BillAmount({ bill, wallets }: { bill: Bill; wallets: Wallet[] }) {
  const today = manilaToday();
  return (
    <AmountButton
      amount={formatPeso(bill.amount_centavos)}
      label={`${formatPeso(bill.amount_centavos)}. Pay a different amount for ${bill.name}`}
      title={`Pay ${bill.name}`}
    >
      <ActionForm action={payBill} success={`${bill.name} paid`} className="relative grid gap-3">
        <input type="hidden" name="id" value={bill.id} />
        <input type="hidden" name="due_date" value={bill.next_due_date} />
        <Label>
          Amount paid (₱)
          <Input
            key={`${bill.amount_centavos}-${bill.next_due_date}`}
            name="amount"
            inputMode="decimal"
            required
            defaultValue={centavosToInput(bill.amount_centavos)}
            className="tabular"
          />
        </Label>
        {bill.interval_days && (
          <Label>
            Date paid
            <Input key={`on-${bill.payments_made}-${today}`} name="paid_on" type="date" required max={today} defaultValue={today} className="px-2" />
          </Label>
        )}
        <WalletPicker wallets={wallets} label="Pay from" need={bill.amount_centavos} none="Not from a wallet" />
        <p className="text-xs text-muted-foreground">
          Only this payment. The bill stays at {formatPeso(bill.amount_centavos)}.
          {bill.interval_days && bill.next_due_date > today && ` Ran out early? The next due becomes ${plural(bill.interval_days, "day")} after the date paid.`}
        </p>
        <SubmitButton pendingText="Paying…">Mark paid</SubmitButton>
      </ActionForm>
    </AmountButton>
  );
}
