import Form from "next/form";
import Link from "next/link";
import { ActivityItem } from "@/components/activity-item";
import { ACTIVITY_COLUMNS, type ActivityRow } from "@/lib/activity";
import { must } from "@/lib/errors";
import { LoadedAt, NeedsInternet } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { getPayLater } from "@/lib/data";
import { formatPeso } from "@/lib/money";
import { addDays, formatDate, manilaToday, now } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormDialog, PageActions } from "@/components/modal";
import { CashForm, TransferForm } from "@/components/cash-forms";
import type { Wallet } from "@/lib/types";

export const metadata = { title: "Activity" };

const PAGE = 100;
const MOST = 1000; // Supabase returns at most this many rows.

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const show = Math.min(Math.max(Math.floor(Number((await searchParams).show)) || PAGE, PAGE), MOST);
  const supabase = await createClient();
  const today = manilaToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [txRes, walletRes, monthRes, later] = await Promise.all([
    supabase
      .from("transactions")
      .select(ACTIVITY_COLUMNS)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(show),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").order("created_at"),
    supabase.from("transactions").select("type,amount_centavos,category").gte("occurred_on", monthStart).in("type", ["expense", "income", "payment"]),
    getPayLater(supabase, today),
  ]);
  const txs = (must(txRes) ?? []) as unknown as ActivityRow[];
  const allWallets = (must(walletRes) ?? []) as Wallet[];
  const wallets = allWallets.filter((w) => !w.archived);
  const walletById = new Map(allWallets.map((w) => [w.id, w]));
  const month = must(monthRes) ?? [];
  const kind = (m: { type: string; category: string | null }) => (m.type === "payment" && m.category === "bill" ? "bill" : m.type);
  const sum = (t: string) => month.filter((m) => kind(m) === t).reduce((s, m) => s + m.amount_centavos, 0);

  // group by date
  const groups = new Map<string, ActivityRow[]>();
  for (const t of txs) groups.set(t.occurred_on, [...(groups.get(t.occurred_on) ?? []), t]);

  return (
    <div className="relative grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6">
      <LoadedAt at={now()} />
      <header className="lg:col-span-2">
        <h1 className="text-2xl font-bold tracking-tight">Activity</h1>
        <p className="text-sm text-muted-foreground lg:max-xl:invisible">Spending, income, payments and transfers.</p>
      </header>

      <Card className="lg:sticky lg:top-8 lg:col-start-2 lg:row-start-2">
        <h2 className="mb-2 text-sm font-semibold text-muted-foreground">This month</h2>
        <dl className="grid gap-1.5 text-sm">
          {[
            ["Spent", "expense"],
            ["Utang paid", "payment"],
            ["Bills paid", "bill"],
            ["Money in", "income"],
          ].map(([label, type]) => (
            <div key={type} className="flex items-baseline justify-between gap-3">
              <dt>{label}</dt>
              <dd className="text-base font-semibold tabular">{formatPeso(sum(type))}</dd>
            </div>
          ))}
        </dl>
        <Link href="/activity/spending" className="-mb-2 mt-2 flex min-h-11 items-center justify-between gap-3 border-t border-border pt-1 text-sm font-medium text-primary hover:underline">
          Where the money goes <span aria-hidden>→</span>
        </Link>
      </Card>

      {wallets.length === 0 ? (
        <Card className="text-sm text-muted-foreground lg:col-start-1"><Link href="/wallets" className="text-primary underline">Add a wallet</Link> first, then log spending here.</Card>
      ) : (
        <PageActions>
          <FormDialog label="Log spending" primary>
            <CashForm wallets={wallets} type="expense" today={today} later={later} />
          </FormDialog>
          <FormDialog label="Log income">
            <CashForm wallets={wallets} type="income" today={today} />
          </FormDialog>
          {wallets.length > 1 && (
            <FormDialog label="Transfer between wallets">
              <TransferForm wallets={wallets} />
            </FormDialog>
          )}
        </PageActions>
      )}

      <div className="contents lg:grid lg:grid-cols-1 lg:gap-5 lg:col-start-1">
      {txs.length === 0 && <Card className="text-sm text-muted-foreground">Nothing logged yet. Spending, income, payments and transfers show up here.</Card>}
      {[...groups].map(([day, items]) => (
        <section key={day} className="grid gap-1">
          <h2 className="px-1 text-xs font-semibold text-muted-foreground">{day === today ? "Today" : day === addDays(today, -1) ? "Yesterday" : formatDate(day, true)}</h2>
          <Card className="divide-y divide-border p-0 max-lg:overflow-hidden">
            {items.map((t) => (
              <ActivityItem key={t.id} t={t} all={walletById} wallets={wallets} today={today} later={later} />
            ))}
          </Card>
        </section>
      ))}
      {txs.length === show && (
        <div className="grid justify-items-center gap-2 text-center text-xs text-muted-foreground">
          <p>Showing the latest {show}.</p>
          {show < MOST ? (
            <Form action="/activity" scroll={false}>
              <input type="hidden" name="show" value={show + PAGE} />
              <NeedsInternet>
                <Button type="submit" variant="outline">Show older</Button>
              </NeedsInternet>
            </Form>
          ) : (
            <p>Older ones are in your copy: <Link href="/profile" className="text-primary underline">Profile</Link>, then Download my data.</p>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
