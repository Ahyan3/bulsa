import { payInstallment } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { WalletOptions } from "@/components/cash-forms";
import { SubmitButton } from "@/components/submit-button";
import { Select } from "@/components/ui/input";
import { formatPeso } from "@/lib/money";
import type { Wallet } from "@/lib/types";

/** Pick a wallet and mark one installment paid. */
export function PayForm({ id, amount, title, wallets }: { id: string; amount: number; title: string; wallets: Wallet[] }) {
  return (
    <ActionForm action={payInstallment} className="flex gap-2" success={`Paid ${formatPeso(amount)} for ${title}`}>
      <input type="hidden" name="installment_id" value={id} />
      <Select name="wallet_id" aria-label="Pay from" defaultValue={wallets[0]?.id} className="px-2 text-sm">
        <WalletOptions wallets={wallets} />
      </Select>
      <SubmitButton pendingText="Paying…">Mark paid</SubmitButton>
    </ActionForm>
  );
}
