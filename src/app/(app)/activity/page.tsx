import { createClient } from "@/lib/supabase/server";
import { formatPeso } from "@/lib/money";
import { formatDate, manilaToday } from "@/lib/dates";
import { Badge, Card } from "@/components/ui/card";
import { Collapsible } from "@/components/collapsible";
import { ActionForm } from "@/components/action-form";
import { CashForm, TransferForm } from "@/components/cash-forms";
import type { Transaction, Wallet } from "@/lib/types";
import { deleteTransaction } from "../actions";

const PAGE = 100;

export default async function ActivityPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [txRes, walletRes, monthRes] = await Promise.all([
    supabase
      .from("transactions")
      .select("id,wallet_id,to_wallet_id,type,amount_centavos,category,installment_id,credit_line_id,occurred_on,note")
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(PAGE),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").order("created_at"),
    supabase.from("transactions").select("type,amount_centavos").gte("occurred_on", monthStart).in("type", ["expense", "income", "payment"]),
  ]);
  const txs = (txRes.data ?? []) as Transaction[];
  const allWallets = (walletRes.data ?? []) as Wallet[];
  const wallets = allWallets.filter((w) => !w.archived);
  const name = new Map(allWallets.map((w) => [w.id, w.name]));
  const month = monthRes.data ?? [];
  const sum = (t: string) => month.filter((m) => m.type === t).reduce((s, m) => s + m.amount_centavos, 0);

  // group by date
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) groups.set(t.occurred_on, [...(groups.get(t.occurred_on) ?? []), t]);

  return (
    <div className="grid gap-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Activity</h1>
        <p className="text-sm text-muted-foreground">Spending, income, payments and transfers.</p>
      </header>

      <div className="grid grid-cols-3 gap-2">
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Spent this month</p>
          <p className="font-semibold tabular">{formatPeso(sum("expense"))}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Utang paid</p>
          <p className="font-semibold tabular">{formatPeso(sum("payment"))}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Money in</p>
          <p className="font-semibold tabular">{formatPeso(sum("income"))}</p>
        </Card>
      </div>

      {wallets.length === 0 ? (
        <Card className="text-sm text-muted-foreground">Add a wallet first to log spending.</Card>
      ) : (
        <>
          <Collapsible summary="Log spending">
            <CashForm wallets={wallets} type="expense" today={today} />
          </Collapsible>
          <Collapsible summary="Log income">
            <CashForm wallets={wallets} type="income" today={today} />
          </Collapsible>
          {wallets.length > 1 && (
            <Collapsible summary="Transfer between wallets">
              <TransferForm wallets={wallets} />
            </Collapsible>
          )}
        </>
      )}

      {txs.length === 0 && <Card className="text-sm text-muted-foreground">No activity yet.</Card>}
      {[...groups].map(([day, items]) => (
        <section key={day} className="grid gap-1">
          <h2 className="px-1 text-xs font-semibold text-muted-foreground">{day === today ? "Today" : formatDate(day, true)}</h2>
          <Card className="divide-y divide-border p-0">
            {items.map((t) => {
              const sign = t.type === "income" ? "+" : t.type === "transfer" ? "" : "−";
              const label =
                t.type === "transfer"
                  ? `${name.get(t.wallet_id ?? "") ?? "?"} → ${name.get(t.to_wallet_id ?? "") ?? "?"}`
                  : t.type === "payment"
                    ? t.credit_line_id ? "Credit line payment" : "Utang payment"
                    : t.category || (t.type === "income" ? "Income" : "Spending");
              return (
                <div key={t.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{label}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {t.type !== "transfer" && (name.get(t.wallet_id ?? "") ?? "Deleted wallet")}
                      {t.note ? ` · ${t.note}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-semibold tabular ${t.type === "income" ? "text-emerald-600 dark:text-emerald-400" : ""}`}
                    >
                      {sign}
                      {formatPeso(t.amount_centavos)}
                    </span>
                    {t.type === "payment" ? (
                      <Badge>paid</Badge>
                    ) : (
                      <ActionForm action={deleteTransaction}>
                        <input type="hidden" name="id" value={t.id} />
                        <button className="text-xs text-muted-foreground hover:text-destructive" aria-label="Delete and undo">
                          ✕
                        </button>
                      </ActionForm>
                    )}
                  </div>
                </div>
              );
            })}
          </Card>
        </section>
      ))}
      {txs.length === PAGE && <p className="text-center text-xs text-muted-foreground">Showing the latest {PAGE}.</p>}
    </div>
  );
}
