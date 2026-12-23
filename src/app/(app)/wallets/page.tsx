import { createClient } from "@/lib/supabase/server";
import { ImageAutofill } from "@/components/image-autofill";
import { BrandLogo } from "@/components/brand-logo";
import { WalletShortcuts, WalletTicks } from "@/components/wallet-brands";
import { WALLET_CHOICES } from "@/lib/brands";
import { must } from "@/lib/errors";
import { centavosToInput, formatPeso } from "@/lib/money";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Collapsible } from "@/components/collapsible";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import { SubmitButton } from "@/components/submit-button";
import { WALLET_TYPE_LABEL, type Wallet } from "@/lib/types";
import { addUsualWallets, addWallet, deleteWallet, renameWallet, setWalletArchived, setWalletBalance } from "../actions";

export const metadata = { title: "Wallets" };

export default async function WalletsPage() {
  const supabase = await createClient();
  const wallets = (must(
    await supabase
      .from("wallets")
      .select("id,name,type,balance_centavos,archived")
      .order("archived")
      .order("created_at"),
  ) ?? []) as Wallet[];
  const active = wallets.filter((w) => !w.archived);
  const archived = wallets.filter((w) => w.archived);
  const have = new Set(wallets.map((w) => w.name.toLowerCase()));
  const unused = WALLET_CHOICES.filter((c) => !have.has(c.name.toLowerCase()));
  const total = active.reduce((s, w) => s + w.balance_centavos, 0);

  return (
    <div className="grid gap-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Wallets</h1>
        <p className="text-sm text-muted-foreground tabular">Total {formatPeso(total)}</p>
      </header>

      {wallets.length === 0 && (
        <Card className="grid gap-3">
          <div>
            <h2 className="font-semibold">Where is your money?</h2>
            <p className="text-sm text-muted-foreground">Tap the ones you use. They start at ₱0, then you set each balance.</p>
          </div>
          <ActionForm action={addUsualWallets} className="grid gap-3">
            <WalletTicks choices={WALLET_CHOICES} />
            <SubmitButton pendingText="Adding…">Add these wallets</SubmitButton>
          </ActionForm>
        </Card>
      )}

      <div className="grid gap-2 empty:hidden">
        {active.map((w) => (
          <Card key={w.id} className="grid gap-3">
            <div className="flex items-center gap-3">
              <BrandLogo name={w.name} cash={w.type === "cash"} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{w.name}</p>
                <p className="text-xs text-muted-foreground">{WALLET_TYPE_LABEL[w.type]}</p>
              </div>
              <p className="text-lg font-semibold tabular">{formatPeso(w.balance_centavos)}</p>
            </div>
            <ActionForm action={setWalletBalance} success={`${w.name} balance updated`} className="flex gap-2">
              <input type="hidden" name="id" value={w.id} />
              <Input
                name="balance"
                inputMode="decimal"
                defaultValue={centavosToInput(w.balance_centavos)}
                aria-label={`${w.name} balance`}
                className="tabular"
                key={w.balance_centavos}
              />
              <SubmitButton variant="outline">Update</SubmitButton>
            </ActionForm>
            <details>
              <summary className="-mb-2 flex min-h-9 cursor-pointer items-center text-sm font-medium text-primary">Rename, hide or delete</summary>
              <ActionForm action={renameWallet} success="Wallet saved" className="mt-3 grid grid-cols-2 gap-2">
                <input type="hidden" name="id" value={w.id} />
                <Input name="name" defaultValue={w.name} aria-label="Wallet name" required maxLength={60} />
                <Select name="type" defaultValue={w.type} aria-label="Wallet type">
                  <option value="ewallet">E-wallet</option>
                  <option value="bank">Bank</option>
                  <option value="cash">Cash</option>
                </Select>
                <SubmitButton variant="outline" className="col-span-2">Save</SubmitButton>
              </ActionForm>
              <div className="mt-2 flex flex-wrap gap-x-6">
                <ActionForm action={setWalletArchived} success={`${w.name} hidden`}>
                  <input type="hidden" name="id" value={w.id} />
                  <input type="hidden" name="archived" value="true" />
                  <button className="min-h-9 text-sm text-muted-foreground hover:underline">Hide wallet</button>
                </ActionForm>
                <ActionForm action={deleteWallet} success={`${w.name} deleted`}>
                  <input type="hidden" name="id" value={w.id} />
                  <ConfirmButton confirm="Tap again to delete">Delete wallet</ConfirmButton>
                </ActionForm>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">A hidden wallet isn&apos;t counted in your balance. Deleting also removes its allowance schedules; history stays.</p>
            </details>
          </Card>
        ))}
      </div>

      <Collapsible summary="Add a wallet">
        <ActionForm action={addWallet} resetOnSuccess success="Wallet added" className="grid gap-3">
          {unused.length > 0 && <WalletShortcuts choices={unused} />}
          <ImageAutofill kind="wallet" />
          <Label>
            Name
            <Input name="name" required maxLength={60} placeholder="Maya" />
          </Label>
          <Label>
            Type
            <Select name="type" defaultValue="ewallet">
              <option value="ewallet">E-wallet</option>
              <option value="bank">Bank</option>
              <option value="cash">Cash</option>
            </Select>
          </Label>
          <Label>
            Current balance (₱)
            <Input name="balance" inputMode="decimal" defaultValue="0.00" required className="tabular" />
          </Label>
          <SubmitButton>Add wallet</SubmitButton>
        </ActionForm>
      </Collapsible>

      {archived.length > 0 && (
        <Collapsible summary={`Hidden wallets (${archived.length})`}>
          <div className="grid gap-2">
            {archived.map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <BrandLogo name={w.name} cash={w.type === "cash"} size="sm" />
                  <span className="truncate">{w.name}</span>
                  <span className="shrink-0 text-muted-foreground tabular">{formatPeso(w.balance_centavos)}</span>
                </span>
                <ActionForm action={setWalletArchived} success={`${w.name} is back`}>
                  <input type="hidden" name="id" value={w.id} />
                  <input type="hidden" name="archived" value="false" />
                  <button className="min-h-9 font-medium text-primary hover:underline">Show</button>
                </ActionForm>
              </div>
            ))}
          </div>
        </Collapsible>
      )}
    </div>
  );
}
