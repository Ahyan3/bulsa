import { payBill } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { WalletPicker } from "@/components/wallet-picker";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { centavosToInput } from "@/lib/money";
import type { Bill, Wallet } from "@/lib/types";

/** Pay a bill's next due. The amount can be changed, for bills that aren't the same every month. */
export function BillPayForm({ bill, wallets }: { bill: Bill; wallets: Wallet[] }) {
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
        className="flex-1 tabular"
        key={`${bill.amount_centavos}-${bill.next_due_date}`}
      />
      <SubmitButton pendingText="Paying…">Paid</SubmitButton>
    </ActionForm>
  );
}
