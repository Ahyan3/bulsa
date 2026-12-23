import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import { ActivityLine } from "@/components/activity-line";
import { ACTIVITY_COLUMNS, activityText, type ActivityRow } from "@/lib/activity";
import { must } from "@/lib/errors";
import { LoadedAt } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { getPayLater } from "@/lib/data";
import { formatPeso } from "@/lib/money";
import { addDays, formatDate, manilaToday, now } from "@/lib/dates";
import { Card } from "@/components/ui/card";
import { FormDialog, PageActions } from "@/components/modal";
import { ActionForm } from "@/components/action-form";
import { CashForm, TransferForm } from "@/components/cash-forms";
import type { Wallet } from "@/lib/types";
import { deleteTransaction } from "../actions";

export const metadata = { title: "Activity" };

const PAGE = 100;

export default async function ActivityPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [txRes, walletRes, monthRes, later] = await Promise.all([
    supabase
      .from("transactions")
      .select(ACTIVITY_COLUMNS)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(PAGE),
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
          <Card className="divide-y divide-border p-0">
            {items.map((t) => (
              <div key={t.id} className="px-4">
                <ActivityLine t={t} wallets={walletById}>
                  {t.type !== "payment" && (
                    <ActionForm action={deleteTransaction} success={t.installment_id ? "Deleted, and taken off your utang." : "Deleted. Balance put back."}>
                      <input type="hidden" name="id" value={t.id} />
                      <ConfirmButton confirm="Delete?" aria-label={`Delete ${activityText(t, walletById).label}`} className="-mr-2 min-w-9 justify-center">
                        ✕
                      </ConfirmButton>
                    </ActionForm>
                  )}
                </ActivityLine>
              </div>
            ))}
          </Card>
        </section>
      ))}
      {txs.length === PAGE && <p className="text-center text-xs text-muted-foreground">Showing the latest {PAGE}.</p>}
      </div>
    </div>
  );
}
