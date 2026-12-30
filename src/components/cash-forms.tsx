"use client";

import { ActionForm } from "@/components/action-form";
import { ImageAutofill } from "@/components/image-autofill";
import { PaidFrom } from "@/components/paid-from";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";
import { WalletPicker } from "@/components/wallet-picker";
import type { PayLater } from "@/lib/paylater";
import { EXPENSE_CATEGORIES, type Wallet } from "@/lib/types";
import { centavosToInput } from "@/lib/money";
import { recordCash, transfer } from "@/app/(app)/actions";
import { useConnection, useToday } from "@/lib/connection";
import { keepWaiting } from "@/lib/waiting-store";

type Same = { amount?: number; note?: string | null };

/** Log money spent or received. Works offline too: then it waits on the device (src/lib/waiting.ts). Changes the wallet balance, or adds an utang when paid with one of `later`. `amount`, `category` and `note` start it filled in. */
export function CashForm({
  wallets,
  type = "expense",
  today: serverToday,
  walletId,
  later,
  amount,
  category,
  note,
}: { wallets: Wallet[]; type?: "expense" | "income"; today: string; walletId?: string; later?: PayLater; category?: string | null } & Same) {
  const today = useToday(serverToday); // A saved copy of this screen can be days old.
  const { offline } = useConnection();
  const picked = Math.max(EXPENSE_CATEGORIES.findIndex((c) => c.name === category), 0);
  return (
    <ActionForm action={recordCash} resetOnSuccess success={type === "expense" ? "Spending logged" : "Income logged"} keep={(fd) => keepWaiting(fd, wallets)} className="grid grid-cols-2 gap-3">
      <input type="hidden" name="type" value={type} />
      {type === "expense" && !offline && <ImageAutofill kind="expense" />}
      <Label className="col-span-2">
        Amount (₱)
        <Input name="amount" inputMode="decimal" required defaultValue={amount && centavosToInput(amount)} placeholder="150.00" className="h-14 text-2xl font-semibold tabular md:text-2xl" />
      </Label>
      {type === "expense" ? (
        <fieldset className="col-span-2">
          <legend className="mb-1.5 text-sm font-medium">Category</legend>
          <div className="grid grid-cols-3 gap-2">
            {EXPENSE_CATEGORIES.map((c, n) => (
              <label
                key={c.name}
                className="press flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border border-border bg-background px-1 py-1.5 text-center text-xs font-medium has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-2 has-focus-visible:ring-ring"
              >
                <input type="radio" name="category" value={c.name} defaultChecked={n === picked} className="sr-only" />
                <span aria-hidden className="text-lg leading-tight">{c.emoji}</span>
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <Label className="col-span-2">
          Category
          <Input name="category" defaultValue={category ?? ""} placeholder="Gift, sideline" />
        </Label>
      )}
      {type === "expense" && later?.lenders.length && !offline ? (
        <PaidFrom wallets={wallets} later={later} today={today} walletId={walletId} className="col-span-2" />
      ) : (
        <WalletPicker wallets={wallets} label={type === "expense" ? "Paid from" : "Into"} defaultValue={walletId} className="col-span-2" />
      )}
      <details className="col-span-2">
        <summary className="flex min-h-9 cursor-pointer items-center text-sm font-medium text-primary">Date and note</summary>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Label>
            Date
            <Input key={today} name="occurred_on" type="date" defaultValue={today} max={today} />
          </Label>
          <Label>
            Note
            <Input name="note" defaultValue={note ?? ""} placeholder="Optional" />
          </Label>
        </div>
      </details>
      {offline && <p className="col-span-2 text-xs text-muted-foreground">You&apos;re offline. This stays on your phone, and Bulsa saves it when you&apos;re back online.</p>}
      <SubmitButton className="col-span-2">{type === "expense" ? "Log spending" : "Log income"}</SubmitButton>
    </ActionForm>
  );
}

export function TransferForm({ wallets, from = wallets[0]?.id, to = wallets.find((w) => w.id !== from)?.id, amount, note }: { wallets: Wallet[]; from?: string; to?: string } & Same) {
  return (
    <ActionForm action={transfer} resetOnSuccess success="Transfer saved" className="grid grid-cols-2 gap-3">
      <WalletPicker wallets={wallets} name="from_wallet_id" label="From" defaultValue={from} className="col-span-2" />
      <WalletPicker wallets={wallets} name="to_wallet_id" label="To" defaultValue={to} className="col-span-2" />
      <Label>
        Amount (₱)
        <Input name="amount" inputMode="decimal" required defaultValue={amount && centavosToInput(amount)} placeholder="500.00" className="tabular" />
      </Label>
      <Label>
        Note
        <Input name="note" defaultValue={note ?? ""} placeholder="Cash in, fees…" />
      </Label>
      <p className="col-span-2 text-xs text-muted-foreground">Transfers move money between wallets. They are not spending.</p>
      <SubmitButton className="col-span-2">Transfer</SubmitButton>
    </ActionForm>
  );
}
