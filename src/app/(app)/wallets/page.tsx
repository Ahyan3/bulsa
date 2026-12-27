import { LoadedAt } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { ImageAutofill } from "@/components/image-autofill";
import { BrandLogo } from "@/components/brand-logo";
import { WalletShortcuts, WalletTicks } from "@/components/wallet-brands";
import { WALLET_CHOICES } from "@/lib/brands";
import { must } from "@/lib/errors";
import { formatPeso } from "@/lib/money";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Choices } from "@/components/choices";
import { Collapsible } from "@/components/collapsible";
import { FormDialog, PageActions } from "@/components/modal";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { WALLET_TYPE_LABEL } from "@/lib/types";
import { WalletDashboard, type DashWallet } from "@/components/wallet-dashboard";
import { ACTIVITY_COLUMNS, type ActivityRow } from "@/lib/activity";
import { getPayLater } from "@/lib/data";
import { addDays, manilaToday, now } from "@/lib/dates";
import { addUsualWallets, addWallet, setWalletArchived } from "../actions";

export const metadata = { title: "Wallets" };

/** Supabase returns at most this many rows. */
const MAX_ROWS = 1000;
const WALLET_TYPES = Object.entries(WALLET_TYPE_LABEL).map(([value, label]) => ({ value, label }));

export default async function WalletsPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [walletRes, activityRes, later] = await Promise.all([
    supabase.from("wallets").select("id,name,type,balance_centavos,archived,created_at").order("archived").order("created_at"),
    supabase
      .from("transactions")
      .select(ACTIVITY_COLUMNS)
      .gte("occurred_on", addDays(today, -91))
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS),
    getPayLater(supabase, today),
  ]);
  const wallets = (must(walletRes) ?? []) as DashWallet[];
  const rows = (must(activityRes) ?? []) as unknown as ActivityRow[];
  // Too much activity to load it all: the oldest day may be incomplete, so the trend starts after it.
  const since = rows.length === MAX_ROWS ? addDays(rows[MAX_ROWS - 1].occurred_on, 1) : null;
  const active = wallets.filter((w) => !w.archived);
  const archived = wallets.filter((w) => w.archived);
  const have = new Set(wallets.map((w) => w.name.toLowerCase()));
  const unused = WALLET_CHOICES.filter((c) => !have.has(c.name.toLowerCase()));

  return (
    <div className="relative grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] xl:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_auto_auto_1fr] lg:items-start lg:gap-6">
      <LoadedAt at={now()} />
      <header className="lg:col-span-2">
        <h1 className="text-2xl font-bold tracking-tight">Wallets</h1>
      </header>

      {wallets.length === 0 && (
        <Card className="grid gap-3 lg:col-span-2 lg:max-w-2xl">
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

      {active.length > 0 && <WalletDashboard wallets={active} hidden={archived} rows={rows} today={today} since={since} later={later} />}

      <PageActions>
      <FormDialog label="Add a wallet" primary>
        <ActionForm action={addWallet} resetOnSuccess success="Wallet added" className="grid gap-3">
          {unused.length > 0 && <WalletShortcuts choices={unused} />}
          <ImageAutofill kind="wallet" />
          <Label>
            Name
            <Input name="name" required maxLength={60} placeholder="Maya" />
          </Label>
          <Choices name="type" label="Type" options={WALLET_TYPES} defaultValue="ewallet" />
          <Label>
            Current balance (₱)
            <Input name="balance" inputMode="decimal" defaultValue="0.00" required className="tabular" />
          </Label>
          <SubmitButton>Add wallet</SubmitButton>
        </ActionForm>
      </FormDialog>
      </PageActions>

      {archived.length > 0 && (
        <Collapsible summary={`Hidden wallets (${archived.length})`} className="lg:col-start-1">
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
