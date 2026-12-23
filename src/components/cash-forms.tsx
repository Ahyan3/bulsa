import { ActionForm } from "@/components/action-form";
import { ImageAutofill } from "@/components/image-autofill";
import { LogoPicker } from "@/components/logo-picker";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";
import { formatPeso } from "@/lib/money";
import { EXPENSE_CATEGORIES, type Wallet } from "@/lib/types";
import { recordCash, transfer } from "@/app/(app)/actions";

/**
 * Wallets with their logo and balance. `need`: marks the ones that can't cover this amount.
 * `none`: adds a last option, value "none", for money that didn't come from a wallet here.
 */
export function WalletPicker({
  wallets,
  name = "wallet_id",
  need = 0,
  none,
  ...props
}: { wallets: Wallet[]; name?: string; need?: number; none?: string } & Omit<React.ComponentProps<typeof LogoPicker>, "name" | "options">) {
  return (
    <LogoPicker
      {...props}
      name={name}
      options={[
        ...wallets.map((w) => ({
          value: w.id,
          label: w.name,
          detail: formatPeso(w.balance_centavos),
          cash: w.type === "cash",
          short: w.balance_centavos < need,
        })),
        ...(none ? [{ value: "none", label: none, blank: true }] : []),
      ]}
    />
  );
}

/** Log money spent or received. Changes the wallet balance. */
export function CashForm({ wallets, type = "expense", today, walletId }: { wallets: Wallet[]; type?: "expense" | "income"; today: string; walletId?: string }) {
  return (
    <ActionForm action={recordCash} resetOnSuccess success={type === "expense" ? "Spending logged" : "Income logged"} className="grid grid-cols-2 gap-3">
      <input type="hidden" name="type" value={type} />
      {type === "expense" && <ImageAutofill kind="expense" />}
      <Label className="col-span-2">
        Amount (₱)
        <Input name="amount" inputMode="decimal" required placeholder="150.00" className="h-14 text-2xl font-semibold tabular md:text-2xl" />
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
                <input type="radio" name="category" value={c.name} defaultChecked={n === 0} className="sr-only" />
                <span aria-hidden className="text-lg leading-tight">{c.emoji}</span>
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <Label className="col-span-2">
          Category
          <Input name="category" placeholder="Gift, sideline" />
        </Label>
      )}
      <WalletPicker wallets={wallets} label={type === "expense" ? "Paid from" : "Into"} defaultValue={walletId} className="col-span-2" />
      <details className="col-span-2">
        <summary className="flex min-h-9 cursor-pointer items-center text-sm font-medium text-primary">Date and note</summary>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Label>
            Date
            <Input name="occurred_on" type="date" defaultValue={today} max={today} />
          </Label>
          <Label>
            Note
            <Input name="note" placeholder="Optional" />
          </Label>
        </div>
      </details>
      <SubmitButton className="col-span-2">{type === "expense" ? "Log spending" : "Log income"}</SubmitButton>
    </ActionForm>
  );
}

export function TransferForm({ wallets, from = wallets[0]?.id }: { wallets: Wallet[]; from?: string }) {
  return (
    <ActionForm action={transfer} resetOnSuccess success="Transfer saved" className="grid grid-cols-2 gap-3">
      <WalletPicker wallets={wallets} name="from_wallet_id" label="From" defaultValue={from} className="col-span-2" />
      <WalletPicker wallets={wallets} name="to_wallet_id" label="To" defaultValue={wallets.find((w) => w.id !== from)?.id} className="col-span-2" />
      <Label>
        Amount (₱)
        <Input name="amount" inputMode="decimal" required placeholder="500.00" className="tabular" />
      </Label>
      <Label>
        Note
        <Input name="note" placeholder="Cash in, fees…" />
      </Label>
      <p className="col-span-2 text-xs text-muted-foreground">Transfers move money between wallets. They are not spending.</p>
      <SubmitButton className="col-span-2">Transfer</SubmitButton>
    </ActionForm>
  );
}
