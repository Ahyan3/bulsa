"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { deleteWallet, renameWallet, setWalletArchived } from "@/app/(app)/actions";
import { ActionForm } from "@/components/action-form";
import { ActivityLine } from "@/components/activity-line";
import { BalanceChart, Segments } from "@/components/balance-chart";
import { BalanceForm } from "@/components/balance-form";
import { BrandLogo } from "@/components/brand-logo";
import { Choices } from "@/components/choices";
import { CashForm } from "@/components/cash-forms";
import { DeleteForm } from "@/components/delete-form";
import { SwipeCard } from "@/components/swipe-card";
import { ConfirmButton } from "@/components/confirm-button";
import { FormDialog, Modal } from "@/components/modal";
import { QuickActions } from "@/components/quick-actions";
import { SubmitButton } from "@/components/submit-button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import type { ActivityRow } from "@/lib/activity";
import { addDays, daysBetween, formatDate, manilaDate } from "@/lib/dates";
import { balanceHistory, moneyMoved, periodsFor, type BalancePoint } from "@/lib/history";
import { byBalance, formatPeso } from "@/lib/money";
import type { PayLater } from "@/lib/paylater";
import { WALLET_TYPE_LABEL, type Wallet, type WalletType } from "@/lib/types";

export type DashWallet = Wallet & { created_at: string };

const WALLET_TYPES = Object.entries(WALLET_TYPE_LABEL).map(([value, label]) => ({ value, label }));
const color = (n: number) => (n < 8 ? `var(--s${n + 1})` : "var(--muted-foreground)");
const signed = (c: number) => `${c > 0 ? "+" : c < 0 ? "−" : ""}${formatPeso(Math.abs(c))}`;
const share = (part: number, whole: number) => {
  const p = (part / whole) * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};

/** Balance, its trend, and money in and out for some wallets, over a period you can switch. */
function Trend({ title, wallets, rows, today, since }: { title: string; wallets: DashWallet[]; rows: ActivityRow[]; today: string; since: string | null }) {
  const [period, setPeriod] = useState(7);
  const [picked, setPicked] = useState<BalancePoint | null>(null);
  const ids = new Set(wallets.map((w) => w.id));
  const mine = rows.filter((t) => ids.has(t.wallet_id ?? "") || ids.has(t.to_wallet_id ?? ""));
  const balance = wallets.reduce((s, w) => s + w.balance_centavos, 0);

  // History starts when the first wallet was added, or earlier if older activity was logged.
  const first = [...wallets.map((w) => manilaDate(w.created_at)), ...mine.map((t) => t.occurred_on), today].sort()[0];
  const begin = since && since > first ? since : first;
  const periods = periodsFor(daysBetween(begin, today) + 1);
  const from = addDays(today, 1 - period); // 7D is today and the 6 days before it.
  const start = from > begin ? from : begin;
  const span = daysBetween(start, today) + 1;
  const points = balanceHistory(balance, mine, ids, start, today);
  const moved = moneyMoved(mine, ids, start);
  const change = moved.in - moved.out;

  return (
    <Card className="grid gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{picked ? formatDate(picked.date) : title}</p>
          <p className={`text-3xl font-bold tracking-tight tabular ${(picked?.centavos ?? balance) < 0 ? "text-destructive" : ""}`}>
            {formatPeso(picked?.centavos ?? balance)}
          </p>
          {points.length > 1 && (
            <p className="text-xs text-muted-foreground tabular">
              {change === 0 ? "No change" : signed(change)} in the last {span} days
            </p>
          )}
        </div>
        {periods.length > 1 && <Segments label="Period" value={period} onChange={setPeriod} options={periods.map((d) => ({ value: d, label: `${d}D` }))} />}
      </div>
      {points.length > 1 ? (
        <BalanceChart key={period} points={points} label={`${title} per day`} onPick={setPicked} />
      ) : (
        <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">Your balance line starts tomorrow. Log spending and money in as they happen to fill it.</p>
      )}
      <dl className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Money in{span === 1 ? " today" : ""}</dt>
          <dd className="font-semibold text-emerald-700 tabular dark:text-emerald-400">{formatPeso(moved.in)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Money out{span === 1 ? " today" : ""}</dt>
          <dd className="font-semibold tabular">{formatPeso(moved.out)}</dd>
        </div>
      </dl>
      {points.length > 1 && <p className="text-xs text-muted-foreground">Worked out from your logged activity. A balance you typed in counts as if it was always there.</p>}
    </Card>
  );
}

function EditWallet({ wallet: w }: { wallet: Wallet }) {
  return (
    <ActionForm action={renameWallet} success="Wallet saved" className="grid gap-3">
      <input type="hidden" name="id" value={w.id} />
      <Label>
        Name
        <Input name="name" defaultValue={w.name} required maxLength={60} />
      </Label>
      <Choices name="type" label="Type" options={WALLET_TYPES} defaultValue={w.type} />
      <SubmitButton>Save</SubmitButton>
    </ActionForm>
  );
}

/** Everything about one wallet: its trend, what happened in it, and what you can do with it. */
function WalletSheet({ wallet: w, wallets, all, rows, today, since, later }: { wallet: DashWallet; wallets: DashWallet[]; all: Map<string, Wallet>; rows: ActivityRow[]; today: string; since: string | null; later: PayLater }) {
  const mine = rows.filter((t) => t.wallet_id === w.id || t.to_wallet_id === w.id);
  return (
    <div className="grid gap-4">
      <Trend title="Balance" wallets={[w]} rows={rows} today={today} since={since} />
      <QuickActions wallets={wallets} today={today} walletId={w.id} later={later} />
      <BalanceForm wallet={w} label="Balance now (₱)" />
      <section>
        <h3 className="text-sm font-semibold">Recent activity</h3>
        {mine.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">Nothing logged in {w.name} yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {mine.slice(0, 10).map((t) => (
              <ActivityLine key={t.id} t={t} wallets={all} inWallet={w.id} date={t.occurred_on === today ? "Today" : formatDate(t.occurred_on)} />
            ))}
          </div>
        )}
      </section>
      <FormDialog label="Rename, hide or delete" title={w.name} variant="link">
        <EditWallet wallet={w} />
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
      </FormDialog>
    </div>
  );
}

/** `wallets` are the ones that count, `hidden` only give old activity a name. `since`: activity before it wasn't loaded. */
export function WalletDashboard({ wallets, hidden, rows, today, since, later }: { wallets: DashWallet[]; hidden: Wallet[]; rows: ActivityRow[]; today: string; since: string | null; later: PayLater }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<string | null>(null); // Kept while the dialog closes.
  const [group, setGroup] = useState<"wallet" | "type">("wallet");
  const all = new Map([...wallets, ...hidden].map((w) => [w.id, w]));
  const current = wallets.find((w) => w.id === sheet);

  function show(id: string) {
    setSheet(id);
    setOpenId(id);
  }
  function hide() {
    setOpenId(null);
    if (location.hash) history.replaceState(null, "", location.pathname);
  }

  // Home links to one wallet as /wallets#<id>.
  useEffect(() => {
    const read = () => {
      const id = location.hash.slice(1);
      if (!id) return;
      setSheet(id);
      setOpenId(id);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // Only the list and the bar. Colors stay with their wallet when the order changes.
  const sorted = byBalance(wallets);
  const positive = wallets.reduce((s, w) => s + Math.max(w.balance_centavos, 0), 0);
  const colorOf = new Map(wallets.map((w, n) => [w.id, color(n)]));
  const types = (Object.keys(WALLET_TYPE_LABEL) as WalletType[])
    .map((type, n) => {
      const list = wallets.filter((w) => w.type === type);
      return { type, color: color(n), count: list.length, total: list.reduce((s, w) => s + w.balance_centavos, 0) };
    })
    .filter((t) => t.count > 0)
    .sort((a, b) => b.total - a.total);
  const byType = group === "type" && types.length > 1;
  const parts = byType
    ? types.map((t) => ({ id: t.type, name: WALLET_TYPE_LABEL[t.type], amount: t.total, color: t.color }))
    : sorted.map((w) => ({ id: w.id, name: w.name, amount: w.balance_centavos, color: colorOf.get(w.id)! }));

  return (
    <>
      <Trend title={wallets.length === 1 ? "In your wallet" : `In ${wallets.length} wallets`} wallets={wallets} rows={rows} today={today} since={since} />
      <QuickActions wallets={wallets} today={today} balances later={later} />

      {/* On a computer: beside everything else on the page. */}
      <Card className="grid gap-3 lg:col-start-2 lg:row-span-3 lg:row-start-2">
        <div className="flex min-h-9 items-center justify-between gap-3">
          <h2 className="font-semibold">Where it is</h2>
          {types.length > 1 && (
            <Segments label="Group by" value={group} onChange={setGroup} options={[{ value: "wallet", label: "Wallet" }, { value: "type", label: "Type" }]} />
          )}
        </div>
        {positive > 0 && (
          <div className="flex h-6 gap-0.5 overflow-hidden rounded-md">
            {parts
              .filter((p) => p.amount > 0)
              .map((p) => {
                const style = { flexGrow: p.amount, flexBasis: 0, minWidth: 4, backgroundColor: p.color };
                const text = `${p.name}: ${formatPeso(p.amount)}, ${share(p.amount, positive)}`;
                return byType ? (
                  <span key={p.id} title={text} style={style} />
                ) : (
                  <button key={p.id} type="button" title={text} aria-label={text} onClick={() => show(p.id)} style={style} className="transition-opacity hover:opacity-80" />
                );
              })}
          </div>
        )}
        {byType ? (
          <ul className="divide-y divide-border">
            {types.map((t) => (
              <li key={t.type} className="flex min-h-14 items-center gap-3">
                <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: t.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{WALLET_TYPE_LABEL[t.type]}</span>
                  <span className="text-xs text-muted-foreground">
                    {t.count === 1 ? "1 wallet" : `${t.count} wallets`}
                    {t.total > 0 && ` · ${share(t.total, positive)}`}
                  </span>
                </span>
                <span className="font-semibold tabular">{formatPeso(t.total)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="-mx-4 lg:-mx-2">
            {sorted.map((w) => (
              <li key={w.id}>
                <SwipeCard
                  name={w.name}
                  start={[
                    { label: "Edit", icon: "edit", title: `Edit ${w.name}`, body: <EditWallet wallet={w} /> },
                    {
                      label: "Delete",
                      icon: "delete",
                      title: `Delete ${w.name}?`,
                      body: (
                        <DeleteForm action={deleteWallet} id={w.id} success={`${w.name} deleted`} button="Delete wallet">
                          Its {formatPeso(w.balance_centavos)} leaves your total, and its allowance schedules go too. History stays. To keep it, tap the wallet and hide it instead.
                        </DeleteForm>
                      ),
                    },
                  ]}
                  end={[
                    { label: "Money in", icon: "income", title: "Log income", body: <CashForm wallets={wallets} type="income" today={today} walletId={w.id} /> },
                    { label: "Spend", icon: "spend", title: "Log spending", body: <CashForm wallets={wallets} type="expense" today={today} walletId={w.id} later={later} /> },
                  ]}
                >
                <button type="button" aria-haspopup="dialog" onClick={() => show(w.id)} className="press flex min-h-14 w-full items-center gap-3 px-4 text-left max-lg:-outline-offset-2 lg:rounded-lg lg:px-2 hover:bg-muted">
                  <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: colorOf.get(w.id) }} />
                  <BrandLogo name={w.name} cash={w.type === "cash"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{w.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {WALLET_TYPE_LABEL[w.type]}
                      {w.balance_centavos > 0 && ` · ${share(w.balance_centavos, positive)}`}
                    </span>
                  </span>
                  <span className={`font-semibold tabular ${w.balance_centavos < 0 ? "text-destructive" : ""}`}>{formatPeso(w.balance_centavos)}</span>
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </button>
                </SwipeCard>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <section className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Recent activity</h2>
          <Link href="/activity" className="-my-2 py-2 text-sm font-medium text-primary">See all</Link>
        </div>
        <Card className={rows.length ? "divide-y divide-border py-0" : "text-sm text-muted-foreground"}>
          {rows.length === 0 && "Nothing logged yet. Spending, money in, payments and transfers show up here."}
          {rows.slice(0, 5).map((t) => (
            <ActivityLine key={t.id} t={t} wallets={all} date={t.occurred_on === today ? "Today" : formatDate(t.occurred_on)} />
          ))}
        </Card>
      </section>

      <Modal open={openId != null && current != null} onClose={hide} title={current?.name ?? "Wallet"}>
        {current && <WalletSheet key={current.id} wallet={current} wallets={wallets} all={all} rows={rows} today={today} since={since} later={later} />}
      </Modal>
    </>
  );
}
