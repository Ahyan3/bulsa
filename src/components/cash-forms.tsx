import { ActionForm } from "@/components/action-form";
import { ImageAutofill } from "@/components/image-autofill";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label, Select } from "@/components/ui/input";
import { formatPeso } from "@/lib/money";
import { EXPENSE_CATEGORIES, type Wallet } from "@/lib/types";
import { recordCash, transfer } from "@/app/(app)/actions";

export function WalletOptions({ wallets }: { wallets: Wallet[] }) {
  return wallets.map((w) => (
    <option key={w.id} value={w.id}>
      {w.name} ({formatPeso(w.balance_centavos)})
    </option>
  ));
}

/** Log money spent or received. Changes the wallet balance. */
export function CashForm({ wallets, type = "expense", today }: { wallets: Wallet[]; type?: "expense" | "income"; today: string }) {
  return (
    <ActionForm action={recordCash} resetOnSuccess success={type === "expense" ? "Spending logged" : "Income logged"} className="grid grid-cols-2 gap-3">
      <input type="hidden" name="type" value={type} />
      {type === "expense" && <ImageAutofill kind="expense" />}
      <Label>
        Amount (₱)
        <Input name="amount" inputMode="decimal" required placeholder="150.00" className="tabular" />
      </Label>
      <Label>
        {type === "expense" ? "Paid from" : "Into"}
        <Select name="wallet_id" defaultValue={wallets[0]?.id}>
          <WalletOptions wallets={wallets} />
        </Select>
      </Label>
      <Label>
        Category
        {type === "expense" ? (
          <Select name="category" defaultValue="Food">
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        ) : (
          <Input name="category" placeholder="Gift, sideline" />
        )}
      </Label>
      <Label>
        Date
        <Input name="occurred_on" type="date" defaultValue={today} max={today} />
      </Label>
      <Label className="col-span-2">
        Note
        <Input name="note" placeholder="Optional" />
      </Label>
      <SubmitButton className="col-span-2">{type === "expense" ? "Log spending" : "Log income"}</SubmitButton>
    </ActionForm>
  );
}

export function TransferForm({ wallets }: { wallets: Wallet[] }) {
  return (
    <ActionForm action={transfer} resetOnSuccess success="Transfer saved" className="grid grid-cols-2 gap-3">
      <Label>
        From
        <Select name="from_wallet_id" defaultValue={wallets[0]?.id}>
          <WalletOptions wallets={wallets} />
        </Select>
      </Label>
      <Label>
        To
        <Select name="to_wallet_id" defaultValue={wallets[1]?.id ?? wallets[0]?.id}>
          <WalletOptions wallets={wallets} />
        </Select>
      </Label>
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
