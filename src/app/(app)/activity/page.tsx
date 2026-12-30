import Form from "next/form";
import Link from "next/link";
import { ActivityItem } from "@/components/activity-item";
import { ACTIVITY_COLUMNS, activityText, type ActivityRow } from "@/lib/activity";
import { must } from "@/lib/errors";
import { LoadedAt, NeedsInternet } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { getAllActivity, getPayLater } from "@/lib/data";
import { matches, searchWords } from "@/lib/search";
import { formatPeso } from "@/lib/money";
import { spendCategory } from "@/lib/spending";
import { addDays, formatDate, manilaToday, now } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormDialog, PageActions } from "@/components/modal";
import { CashForm, TransferForm } from "@/components/cash-forms";
import type { Wallet } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata = { title: "Activity" };

const PAGE = 100;
const MOST = 1000; // Supabase returns at most this many rows.

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ show?: string | string[]; q?: string | string[] }> }) {
  const params = await searchParams;
  const show = Math.min(Math.max(Math.floor(Number(params.show)) || PAGE, PAGE), MOST);
  const query = String([params.q ?? ""].flat()[0]).trim().slice(0, 100);
  const words = searchWords(query);
  const searching = words.length > 0;
  const supabase = await createClient();
  const today = manilaToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [loaded, walletRes, monthRes, later] = await Promise.all([
    searching
      ? getAllActivity(supabase)
      : supabase
          .from("transactions")
          .select(ACTIVITY_COLUMNS)
          .order("occurred_on", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(show)
          .then((res) => (must(res) ?? []) as unknown as ActivityRow[]),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").order("created_at"),
    supabase.from("transactions").select("type,amount_centavos,category,spend_as").gte("occurred_on", monthStart).in("type", ["expense", "income", "payment"]),
    getPayLater(supabase, today),
  ]);
  const allWallets = (must(walletRes) ?? []) as Wallet[];
  const wallets = allWallets.filter((w) => !w.archived);
  const walletById = new Map(allWallets.map((w) => [w.id, w]));
  const found = searching ? loaded.filter((t) => matches(t, Object.values(activityText(t, walletById)).join(" "), words)) : loaded;
  const txs = found.slice(0, show);
  const month = must(monthRes) ?? [];
  const kind = (m: { type: string; category: string | null; spend_as: string | null }) => (spendCategory(m) != null ? "expense" : m.type === "payment" && m.category === "bill" ? "bill" : m.type);
  const sum = (t: string) => month.filter((m) => kind(m) === t).reduce((s, m) => s + m.amount_centavos, 0);
  const total = (types: string[]) => found.filter((t) => types.includes(t.type)).reduce((s, t) => s + t.amount_centavos, 0);
  const totals = [["out", total(["expense", "payment"])], ["in", total(["income"])]] as const;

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

      <Card className={cn("lg:sticky lg:top-8 lg:col-start-2 lg:row-start-2", searching && "max-lg:hidden")}>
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

      {searching ? null : wallets.length === 0 ? (
        <Card className="text-sm text-muted-foreground lg:col-start-1"><Link href="/wallets" className="text-primary underline">Add a wallet</Link> first, then log spending here.</Card>
      ) : (
        <PageActions>
          <FormDialog label="Log spending" primary worksOffline>
            <CashForm wallets={wallets} type="expense" today={today} later={later} />
          </FormDialog>
          <FormDialog label="Log income" worksOffline>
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
      {(searching || txs.length > 0) && (
        <div className="grid gap-2">
          <Form action="/activity" role="search">
            <NeedsInternet>
              <div className="flex gap-2">
                <Input key={query} type="search" name="q" defaultValue={query} maxLength={100} enterKeyHint="search" autoComplete="off" aria-label="Search activity" placeholder="Note, amount or date" />
                <Button type="submit" variant="outline">Search</Button>
              </div>
            </NeedsInternet>
          </Form>
          {searching && (
            <div className="flex items-start justify-between gap-3 px-1 text-sm">
              <p role="status" className="tabular">
                {found.length === 0 ? `Nothing matches "${query}".` : [`${found.length} found`, ...totals.filter(([, n]) => n > 0).map(([way, n]) => `${formatPeso(n)} ${way}`)].join(" · ")}
              </p>
              <Link href="/activity" className="-my-2 shrink-0 py-2 font-medium text-primary">Clear</Link>
            </div>
          )}
        </div>
      )}
      {txs.length === 0 && searching && (
        <Card className="text-sm text-muted-foreground">Try fewer words, or an amount like 150, a month like December, or a name like GCash.</Card>
      )}
      {txs.length === 0 && !searching && <Card className="text-sm text-muted-foreground">Nothing logged yet. Spending, income, payments and transfers show up here.</Card>}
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
      {(searching ? found.length > show : txs.length === show) && (
        <div className="grid justify-items-center gap-2 text-center text-xs text-muted-foreground">
          <p>Showing the latest {show}.</p>
          {show < MOST ? (
            <Form action="/activity" scroll={false}>
              {searching && <input type="hidden" name="q" value={query} />}
              <input type="hidden" name="show" value={show + PAGE} />
              <NeedsInternet>
                <Button type="submit" variant="outline">Show older</Button>
              </NeedsInternet>
            </Form>
          ) : searching ? (
            <p>Add a word to narrow it down.</p>
          ) : (
            <p>Older ones are in your copy: <Link href="/profile" className="text-primary underline">Profile</Link>, then Download my data.</p>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
