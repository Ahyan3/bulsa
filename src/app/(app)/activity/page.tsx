import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import { BrandLogo } from "@/components/brand-logo";
import { must } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { formatPeso } from "@/lib/money";
import { addDays, formatDate, manilaToday } from "@/lib/dates";
import { Card } from "@/components/ui/card";
import { FormDialog } from "@/components/modal";
import { ActionForm } from "@/components/action-form";
import { CashForm, TransferForm } from "@/components/cash-forms";
import { EXPENSE_CATEGORIES, type Transaction, type Wallet } from "@/lib/types";
import { deleteTransaction } from "../actions";

export const metadata = { title: "Activity" };

type Row = Transaction & {
  installment: { seq: number; utang: { title: string; lender: { name: string } | null } | null } | null;
  credit_line: { name: string; lender: { name: string } | null } | null;
  bill: { name: string } | null;
};

const EMOJI = new Map(EXPENSE_CATEGORIES.map((c) => [c.name, c.emoji]));

/** Spending shows what it was for. Everything else shows where the money went or came from. */
function RowIcon({ t, wallets }: { t: Row; wallets: Map<string, Wallet> }) {
  if (t.type === "expense")
    return <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-lg">{EMOJI.get(t.category ?? "") ?? "✨"}</span>;
  if (t.category === "bill") return <BrandLogo name={t.bill?.name ?? t.note ?? "Bill"} />;
  const lender = t.installment?.utang?.lender?.name ?? t.credit_line?.lender?.name;
  if (t.type === "payment" && lender) return <BrandLogo name={lender} />;
  const w = wallets.get((t.type === "transfer" ? t.to_wallet_id : t.wallet_id) ?? "");
  return w ? <BrandLogo name={w.name} cash={w.type === "cash"} /> : <span aria-hidden className="h-10 w-10 shrink-0 rounded-xl bg-muted" />;
}

const PAGE = 100;

export default async function ActivityPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [txRes, walletRes, monthRes] = await Promise.all([
    supabase
      .from("transactions")
      .select("id,wallet_id,to_wallet_id,type,amount_centavos,category,installment_id,credit_line_id,bill_id,bill_due_date,occurred_on,note,installment:installments(seq,utang:utangs(title,lender:lenders(name))),credit_line:credit_lines(name,lender:lenders(name)),bill:bills(name)")
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(PAGE),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").order("created_at"),
    supabase.from("transactions").select("type,amount_centavos,category").gte("occurred_on", monthStart).in("type", ["expense", "income", "payment"]),
  ]);
  const txs = (must(txRes) ?? []) as unknown as Row[];
  const allWallets = (must(walletRes) ?? []) as Wallet[];
  const wallets = allWallets.filter((w) => !w.archived);
  const name = new Map(allWallets.map((w) => [w.id, w.name]));
  const walletById = new Map(allWallets.map((w) => [w.id, w]));
  const month = must(monthRes) ?? [];
  const kind = (m: { type: string; category: string | null }) => (m.type === "payment" && m.category === "bill" ? "bill" : m.type);
  const sum = (t: string) => month.filter((m) => kind(m) === t).reduce((s, m) => s + m.amount_centavos, 0);

  // group by date
  const groups = new Map<string, Row[]>();
  for (const t of txs) groups.set(t.occurred_on, [...(groups.get(t.occurred_on) ?? []), t]);

  return (
    <div className="grid gap-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Activity</h1>
        <p className="text-sm text-muted-foreground">Spending, income, payments and transfers.</p>
      </header>

      <Card>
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
        <Card className="text-sm text-muted-foreground"><Link href="/wallets" className="text-primary underline">Add a wallet</Link> first, then log spending here.</Card>
      ) : (
        <>
          <FormDialog label="Log spending">
            <CashForm wallets={wallets} type="expense" today={today} />
          </FormDialog>
          <FormDialog label="Log income">
            <CashForm wallets={wallets} type="income" today={today} />
          </FormDialog>
          {wallets.length > 1 && (
            <FormDialog label="Transfer between wallets">
              <TransferForm wallets={wallets} />
            </FormDialog>
          )}
        </>
      )}

      {txs.length === 0 && <Card className="text-sm text-muted-foreground">Nothing logged yet. Spending, income, payments and transfers show up here.</Card>}
      {[...groups].map(([day, items]) => (
        <section key={day} className="grid gap-1">
          <h2 className="px-1 text-xs font-semibold text-muted-foreground">{day === today ? "Today" : day === addDays(today, -1) ? "Yesterday" : formatDate(day, true)}</h2>
          <Card className="divide-y divide-border p-0">
            {items.map((t) => {
              const sign = t.type === "income" ? "+" : t.type === "transfer" ? "" : "−";
              const isBill = t.type === "payment" && t.category === "bill";
              const label =
                t.type === "transfer"
                  ? `${name.get(t.wallet_id ?? "") ?? "?"} → ${name.get(t.to_wallet_id ?? "") ?? "?"}`
                  : t.type === "payment"
                    ? (isBill ? (t.bill?.name ?? t.note ?? "Bill") : (t.installment?.utang?.title ?? t.credit_line?.name ?? "Utang payment"))
                    : t.category === "allowance"
                      ? (t.note ?? "Allowance")
                      : t.category || (t.type === "income" ? "Income" : "Spending");
              const details = [
                t.type !== "transfer" && (name.get(t.wallet_id ?? "") ?? (isBill ? "Not from a wallet" : "Deleted wallet")),
                t.type === "payment" && (isBill ? "Bill" : "Utang payment"),
                t.category === "allowance" ? "Allowance" : !isBill && t.note,
              ].filter((d) => d && d !== label);
              return (
                <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <RowIcon t={t} wallets={walletById} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{label}</p>
                    {details.length > 0 && <p className="truncate text-xs text-muted-foreground">{details.join(" · ")}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className={`text-sm font-semibold tabular ${t.type === "income" ? "text-emerald-600 dark:text-emerald-400" : ""}`}
                    >
                      {sign}
                      {formatPeso(t.amount_centavos)}
                    </span>
                    {t.type !== "payment" && (
                      <ActionForm action={deleteTransaction} success="Deleted. Balance put back.">
                        <input type="hidden" name="id" value={t.id} />
                        <ConfirmButton confirm="Delete?" aria-label={`Delete ${label}`} className="-mr-2 min-w-9 justify-center">
                          ✕
                        </ConfirmButton>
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
