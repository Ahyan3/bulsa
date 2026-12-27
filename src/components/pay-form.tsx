import { payInstallment } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { WalletPicker } from "@/components/wallet-picker";
import { SubmitButton } from "@/components/submit-button";
import { formatPeso } from "@/lib/money";
import type { Wallet } from "@/lib/types";

/** Pick a wallet and mark one installment paid. */
export function PayForm({ id, amount, title, wallets }: { id: string; amount: number; title: string; wallets: Wallet[] }) {
  return (
    <ActionForm action={payInstallment} className="relative flex flex-wrap gap-2" success={`Paid ${formatPeso(amount)} for ${title}`}>
      <input type="hidden" name="installment_id" value={id} />
      <WalletPicker wallets={wallets} label="Pay from" hideLabel need={amount} className="contents" />
      <SubmitButton pendingText="Paying…">Mark paid</SubmitButton>
    </ActionForm>
  );
}
