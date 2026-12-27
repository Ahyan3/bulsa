"use client";

import { deleteTransaction } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { ActivityLine } from "@/components/activity-line";
import { CashForm, TransferForm } from "@/components/cash-forms";
import { ConfirmButton } from "@/components/confirm-button";
import { DeleteForm } from "@/components/delete-form";
import { SwipeCard, type SwipeAction } from "@/components/swipe-card";
import { activityText, type ActivityRow } from "@/lib/activity";
import type { PayLater } from "@/lib/paylater";
import type { Wallet } from "@/lib/types";

/** One entry on the Activity page. On phones: swipe right to delete, left to log the same thing again. */
export function ActivityItem({ t, all, wallets, today, later }: { t: ActivityRow; all: Map<string, Wallet>; wallets: Wallet[]; today: string; later: PayLater }) {
  const { label } = activityText(t, all);
  const success = t.purchase_id ? "Deleted, and taken off your bills." : t.wallet_id ? "Deleted. Balance put back." : "Deleted.";
  // Utang and bill payments are undone where they were made. Credit line payments, and those of something deleted
  // since, are undone here.
  const removable = t.type !== "payment" || (!t.installment_id && !t.bill_id);
  const again = wallets.length > 0 && (t.type === "expense" || (t.type === "income" && t.category !== "allowance" && !t.purchase_id) || (t.type === "transfer" && wallets.length > 1));
  const open = (id: string | null) => (wallets.some((w) => w.id === id) ? id! : undefined);

  const start: SwipeAction[] = removable
    ? [
        {
          label: "Delete",
          icon: "delete",
          title: `Delete ${label}?`,
          body: (
            <DeleteForm action={deleteTransaction} id={t.id} success={success} button="Delete">
              {t.purchase_id
                ? "Its share comes off your monthly bills too, unless part of it is already paid."
                : t.credit_line_id
                  ? "The money goes back to the wallet, and onto what you owe on this credit line."
                  : t.wallet_id
                    ? "The wallet balance goes back to what it was before this."
                    : "No balance changes: it wasn't paid from a wallet."}
            </DeleteForm>
          ),
        },
      ]
    : [];
  const end: SwipeAction[] = again
    ? [
        {
          label: "Repeat",
          icon: "repeat",
          title: `Log ${label} again`,
          body:
            t.type === "transfer" ? (
              <TransferForm wallets={wallets} from={open(t.wallet_id)} to={open(t.to_wallet_id)} amount={t.amount_centavos} note={t.note} />
            ) : (
              <CashForm
                wallets={wallets}
                type={t.type === "income" ? "income" : "expense"}
                today={today}
                walletId={open(t.wallet_id)}
                later={later}
                amount={t.amount_centavos}
                category={t.category}
                note={t.note}
              />
            ),
        },
      ]
    : [];

  return (
    <SwipeCard name={label} start={start} end={end}>
      <div className="px-4">
        <ActivityLine t={t} wallets={all}>
          {removable && (
            <ActionForm action={deleteTransaction} success={success}>
              <input type="hidden" name="id" value={t.id} />
              <ConfirmButton confirm="Delete?" aria-label={`Delete ${label}`} className="-mr-2 min-w-9 justify-center">
                ✕
              </ConfirmButton>
            </ActionForm>
          )}
        </ActivityLine>
      </div>
    </SwipeCard>
  );
}
