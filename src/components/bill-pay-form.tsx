import { payBill } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { WalletPicker } from "@/components/wallet-picker";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { manilaToday } from "@/lib/dates";
import { centavosToInput } from "@/lib/money";
import type { Bill, Wallet } from "@/lib/types";
import { plural } from "@/lib/utils";

/**
 * Pay a bill's next due. The amount can be changed, for bills that aren't the same every time. One by the day also asks
 * when, because the next due counts from then. `early`: says so while it isn't due yet.
 */
export function BillPayForm({ bill, wallets, early }: { bill: Bill; wallets: Wallet[]; early?: boolean }) {
  const today = manilaToday();
  return (
    <ActionForm action={payBill} success={`${bill.name} paid`} className="relative flex flex-wrap gap-2">
      <input type="hidden" name="id" value={bill.id} />
      <input type="hidden" name="due_date" value={bill.next_due_date} />
      <WalletPicker wallets={wallets} label="Pay from" hideLabel need={bill.amount_centavos} none="Not from a wallet" className="w-full" />
      <Input
        name="amount"
        inputMode="decimal"
        required
        aria-label="Amount paid (₱)"
        defaultValue={centavosToInput(bill.amount_centavos)}
        className={bill.interval_days ? "min-w-24 flex-1 tabular" : "flex-1 tabular"}
        key={`${bill.amount_centavos}-${bill.next_due_date}`}
      />
      {bill.interval_days && (
        <Input key={`on-${bill.payments_made}-${today}`} name="paid_on" type="date" required max={today} defaultValue={today} aria-label="Date paid" className="w-36 shrink-0 px-2" />
      )}
      <SubmitButton pendingText="Paying…">Paid</SubmitButton>
      {early && bill.interval_days && bill.next_due_date > today && (
        <p className="w-full text-xs text-muted-foreground">Ran out early? Tap Paid when you buy again. The next due becomes {plural(bill.interval_days, "day")} after that date.</p>
      )}
    </ActionForm>
  );
}
