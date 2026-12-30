import { BalanceForm } from "@/components/balance-form";
import { CashForm, TransferForm } from "@/components/cash-forms";
import { FormDialog } from "@/components/modal";
import type { PayLater } from "@/lib/paylater";
import type { Wallet } from "@/lib/types";

export const ICON = {
  spend: "M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6M9 12h6",
  income: "M12 4v11M7.5 10.5 12 15l4.5-4.5M4 20h16",
  transfer: "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4",
  balance: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
};

/** The things done most, one tap away. `walletId`: start from this wallet. `later`: pay-later apps that spending can go on. */
export function QuickActions({ wallets, today, walletId, balances, later }: { wallets: Wallet[]; today: string; walletId?: string; balances?: boolean; later?: PayLater }) {
  return (
    <div className="grid auto-cols-fr grid-flow-col gap-2">
      <FormDialog variant="tile" label="Spend" title="Log spending" worksOffline icon={ICON.spend}>
        <CashForm wallets={wallets} type="expense" today={today} walletId={walletId} later={later} />
      </FormDialog>
      <FormDialog variant="tile" label="Money in" title="Log income" worksOffline icon={ICON.income}>
        <CashForm wallets={wallets} type="income" today={today} walletId={walletId} />
      </FormDialog>
      {wallets.length > 1 && (
        <FormDialog variant="tile" label="Transfer" title="Transfer between wallets" icon={ICON.transfer}>
          <TransferForm wallets={wallets} from={walletId} />
        </FormDialog>
      )}
      {balances && (
        <FormDialog variant="tile" label="Balances" title="Update balances" icon={ICON.balance} stay>
          <p className="mb-3 text-xs text-muted-foreground">Copy what each app shows now. If a balance went down, Bulsa asks what it was for and logs it.</p>
          <div className="grid gap-3">
            {wallets.map((w) => (
              <BalanceForm key={w.id} wallet={w} />
            ))}
          </div>
        </FormDialog>
      )}
    </div>
  );
}
