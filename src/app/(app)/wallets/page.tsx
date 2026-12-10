import { createClient } from "@/lib/supabase/server";
import { ImageAutofill } from "@/components/image-autofill";
import { centavosToInput, formatPeso } from "@/lib/money";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Collapsible } from "@/components/collapsible";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { WALLET_TYPE_LABEL, type Wallet } from "@/lib/types";
import { addDefaultWallets, addWallet, deleteWallet, renameWallet, setWalletArchived, setWalletBalance } from "../actions";

export default async function WalletsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("wallets")
    .select("id,name,type,balance_centavos,archived")
    .order("archived")
    .order("created_at");
  const wallets = (data ?? []) as Wallet[];
  const active = wallets.filter((w) => !w.archived);
  const archived = wallets.filter((w) => w.archived);
  const total = active.reduce((s, w) => s + w.balance_centavos, 0);

  return (
    <div className="grid gap-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Wallets</h1>
        <p className="text-sm text-muted-foreground tabular">Total {formatPeso(total)}</p>
      </header>

      {wallets.length === 0 && (
        <Card className="grid gap-3">
          <p className="text-sm">Add GoTyme, MariBank, GCash, RCBC and Cash at ₱0, then set each balance.</p>
          <ActionForm action={addDefaultWallets}>
            <SubmitButton className="w-full">Add my usual wallets</SubmitButton>
          </ActionForm>
        </Card>
      )}

      <div className="grid gap-2">
        {active.map((w) => (
          <Card key={w.id} className="grid gap-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">{w.name}</p>
                <p className="text-xs text-muted-foreground">{WALLET_TYPE_LABEL[w.type]}</p>
              </div>
              <p className="text-lg font-semibold tabular">{formatPeso(w.balance_centavos)}</p>
            </div>
            <ActionForm action={setWalletBalance} className="flex gap-2">
              <input type="hidden" name="id" value={w.id} />
              <Input
                name="balance"
                inputMode="decimal"
                defaultValue={centavosToInput(w.balance_centavos)}
                aria-label={`${w.name} balance`}
                className="h-9 tabular"
                key={w.balance_centavos}
              />
              <SubmitButton size="sm" variant="outline" className="h-9">Update</SubmitButton>
            </ActionForm>
            <details>
              <summary className="cursor-pointer text-xs text-muted-foreground">Edit</summary>
              <ActionForm action={renameWallet} className="mt-3 grid grid-cols-2 gap-2">
                <input type="hidden" name="id" value={w.id} />
                <Input name="name" defaultValue={w.name} aria-label="Wallet name" className="h-9" />
                <Select name="type" defaultValue={w.type} aria-label="Wallet type" className="h-9">
                  <option value="ewallet">E-wallet</option>
                  <option value="bank">Bank</option>
                  <option value="cash">Cash</option>
                </Select>
                <SubmitButton size="sm" variant="outline" className="col-span-2">Save</SubmitButton>
              </ActionForm>
              <div className="mt-2 flex gap-4">
                <ActionForm action={setWalletArchived}>
                  <input type="hidden" name="id" value={w.id} />
                  <input type="hidden" name="archived" value="true" />
                  <button className="text-xs text-muted-foreground hover:underline">Hide wallet</button>
                </ActionForm>
                <ActionForm action={deleteWallet}>
                  <input type="hidden" name="id" value={w.id} />
                  <button className="text-xs text-destructive hover:underline">Delete wallet</button>
                </ActionForm>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Delete also removes its allowance schedules. History stays.</p>
            </details>
          </Card>
        ))}
      </div>

      <Collapsible summary="Add a wallet" open={wallets.length === 0 ? false : undefined}>
        <ActionForm action={addWallet} resetOnSuccess className="grid gap-3">
          <ImageAutofill kind="wallet" />
          <Label>
            Name
            <Input name="name" required placeholder="Maya" />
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
              <div key={w.id} className="flex items-center justify-between text-sm">
                <span>
                  {w.name} · <span className="tabular">{formatPeso(w.balance_centavos)}</span>
                </span>
                <ActionForm action={setWalletArchived}>
                  <input type="hidden" name="id" value={w.id} />
                  <input type="hidden" name="archived" value="false" />
                  <button className="text-primary hover:underline">Show</button>
                </ActionForm>
              </div>
            ))}
          </div>
        </Collapsible>
      )}
    </div>
  );
}
