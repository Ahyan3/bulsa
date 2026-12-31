import { payCreditLine, payInstallment } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { NoWallets, PAY_ROW } from "@/components/pay-row";
import { WalletPicker } from "@/components/wallet-picker";
import { SubmitButton } from "@/components/submit-button";
import { centavosToInput, formatPeso } from "@/lib/money";
import type { CreditLine, Wallet } from "@/lib/types";

/** Pick a wallet and mark one installment paid. */
export function PayForm({ id, amount, title, wallets }: { id: string; amount: number; title: string; wallets: Wallet[] }) {
  if (wallets.length === 0) return <NoWallets />;
  return (
    <ActionForm action={payInstallment} className={PAY_ROW} success={`Paid ${formatPeso(amount)} for ${title}`}>
      <input type="hidden" name="installment_id" value={id} />
      <WalletPicker wallets={wallets} label="Pay from" hideLabel need={amount} className="min-w-0 flex-1" />
      <SubmitButton pendingText="Paying…" className="shrink-0">Mark paid</SubmitButton>
    </ActionForm>
  );
}

/** Pick a wallet and pay a credit line's minimum. Any other amount is paid on Payments. */
export function PayMinimumForm({ line, wallets }: { line: CreditLine; wallets: Wallet[] }) {
  if (wallets.length === 0) return <NoWallets />;
  return (
    <ActionForm action={payCreditLine} className={PAY_ROW} success={`${line.name} payment saved`}>
      <input type="hidden" name="id" value={line.id} />
      <input type="hidden" name="amount" value={centavosToInput(line.min_due_centavos)} />
      <WalletPicker wallets={wallets} label="Pay from" hideLabel need={line.min_due_centavos} className="min-w-0 flex-1" />
      <SubmitButton pendingText="Paying…" className="shrink-0">Mark paid</SubmitButton>
    </ActionForm>
  );
}
