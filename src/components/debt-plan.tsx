"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { Collapsible } from "@/components/collapsible";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { monthLabel, salaryIn, type PayChange } from "@/lib/budget";
import { useToday } from "@/lib/connection";
import { formatDate } from "@/lib/dates";
import { formatPeso, parsePeso } from "@/lib/money";
import { lastDueDate, monthsBetween, runPlan, type PlanDebt } from "@/lib/plan";
import { cn, plural } from "@/lib/utils";

/** What you typed, kept on this device like the loan finder's quotes. Nothing is sent to the server. */
const KEY = "debt-plan";
type Choice = { extra: string; keep: boolean };
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const read = () => localStorage.getItem(KEY) ?? "";
function parse(raw: string): Choice {
  try {
    const c = JSON.parse(raw) as Partial<Choice> | null;
    return { extra: typeof c?.extra === "string" ? c.extra : "", keep: c?.keep === true };
  } catch {
    return { extra: "", keep: false };
  }
}
function save(c: Choice) {
  localStorage.setItem(KEY, JSON.stringify(c));
  listeners.forEach((l) => l());
}

const QUICK = [50_000, 100_000, 200_000];

/** "5 months sooner", or null when it changes nothing. */
function sooner(from: string | null | undefined, to: string | null | undefined) {
  const n = from && to ? monthsBetween(to, from) : 0;
  return n > 0 ? `${plural(n, "month")} sooner` : null;
}

export function DebtPlan({ debts, bills, salary: salaryNow, payChange, today: serverToday }: {
  debts: PlanDebt[];
  /** Unpaid bills by month. */
  bills: Record<string, number>;
  salary: number;
  payChange: PayChange | null;
  today: string;
}) {
  const today = useToday(serverToday);
  const raw = useSyncExternalStore(subscribe, read, () => "");
  const choice = useMemo(() => parse(raw), [raw]);
  const { keep } = choice;
  const typed = parsePeso(choice.extra);
  const extra = Math.max(typed ?? 0, 0);
  const invalid = choice.extra.trim() !== "" && (typed == null || typed < 0);

  const { base, kept, notKept } = useMemo(() => {
    const run = (e: number, k: boolean) => runPlan(debts, { extra: e, keep: k, today });
    return { base: run(0, false), kept: run(extra, true), notKept: run(extra, false) };
  }, [debts, extra, today]);
  const plan = keep ? kept : notKept;

  const left = debts.reduce((s, d) => s + d.left, 0);
  const until = lastDueDate(debts, today);
  const changed = extra > 0 || keep;
  const target = debts[0];
  const names = new Map(debts.map((d) => [d.id, d.name]));
  const keptSooner = sooner(notKept.end, kept.end);
  // This month can already be partly paid, so it isn't compared with a whole salary.
  const withBills = plan.months.filter((m) => m.month > today.slice(0, 7)).map((m) => ({ month: m.month, total: m.paid + (bills[m.month] ?? 0) }));
  const heaviest = withBills.reduce<(typeof withBills)[number] | null>((a, m) => (a && a.total >= m.total ? a : m), null);
  const salary = heaviest ? salaryIn(heaviest.month, salaryNow, payChange) : salaryNow;
  const toLiveOn = heaviest ? salary - heaviest.total : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
      <div className="contents lg:grid lg:gap-6">
        <div className="grid gap-1 rounded-xl bg-primary p-4 text-primary-foreground shadow-sm lg:p-6" aria-live="polite">
          <p className="text-sm">{changed ? "With this plan, debt-free by" : "Debt-free by"}</p>
          <p className="text-3xl font-bold tracking-tight lg:text-4xl">
            {changed ? (plan.end ? monthLabel(plan.end) : "No end yet") : until ? formatDate(until, true) : "No end yet"}
          </p>
          <p className="text-sm font-medium tabular">
            {changed
              ? (sooner(base.end, plan.end) ?? (plan.end && !base.end ? "Paying only the minimum never ends it" : "Same month as paying only the dues"))
              : until
                ? "If you pay every due on time and borrow nothing new"
                : "A credit line has no minimum due, or one too small to finish it. Pay extra to see an end."}
          </p>
          <p className="mt-1 text-xs tabular">
            {formatPeso(left)} left to pay{changed && until ? `. Dues only: ${formatDate(until, true)}` : ""}
          </p>
        </div>

        <section className="order-last grid gap-2 lg:order-none">
          <h2 className="font-semibold">Clear them in this order</h2>
          <Card className="divide-y divide-border py-0">
            {debts.map((d, n) => {
              const end = plan.ends.get(d.id);
              const gain = sooner(base.ends.get(d.id), end);
              return (
                <Link key={d.id} href={d.href} className="flex min-h-16 items-center gap-3 py-3 hover:underline">
                  <span aria-hidden className={cn("w-4 shrink-0 text-center text-sm font-semibold tabular", n === 0 ? "text-primary" : "text-muted-foreground")}>{n + 1}</span>
                  <BrandLogo name={d.lender} />
                  <span className="grid min-w-0 flex-1 gap-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate font-medium">{d.name}</span>
                      <span className="font-semibold tabular">{formatPeso(d.left)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span>{end ? `Paid off ${monthLabel(end)}` : "No end yet"}</span>
                      {gain && <Badge tone="success">{gain}</Badge>}
                    </span>
                  </span>
                </Link>
              );
            })}
          </Card>
          <p className="px-1 text-xs text-muted-foreground">
            Pay every due on time first. Then put anything extra on <b>{target.name}</b>
            {target.revolving ? ", because a credit line keeps charging interest on what is left." : ", the smallest one, so you have one less utang soonest."}
          </p>
        </section>
      </div>

      <div className="contents lg:grid lg:gap-6">
        <Card className="grid gap-3">
          <CardTitle className="text-base text-foreground">Pay more than the dues</CardTitle>
          <Label>
            Extra every month (₱)
            <Input
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={choice.extra}
              onChange={(e) => save({ ...choice, extra: e.target.value })}
              aria-invalid={invalid}
              className="tabular"
            />
          </Label>
          {invalid && <p className="text-xs text-destructive">Enter an amount like 500 or 500.50.</p>}
          <div className="grid grid-cols-3 gap-2">
            {QUICK.map((q) => (
              <Button key={q} type="button" variant="outline" size="sm" aria-pressed={extra === q} onClick={() => save({ ...choice, extra: extra === q ? "" : String(q / 100) })} className={cn("tabular", extra === q && "border-primary bg-primary/10 text-primary")}>
                ₱{(q / 100).toLocaleString("en-US")}
              </Button>
            ))}
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={keep} onChange={(e) => save({ ...choice, keep: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" />
            <span>
              When one is paid off, put its payment on the next
              {!keep && kept.end && (keptSooner || !notKept.end) && (
                <span className="block text-xs text-muted-foreground">
                  Debt-free by {monthLabel(kept.end)}{keptSooner && `, ${keptSooner}`}
                </span>
              )}
            </span>
          </label>
          {changed && heaviest && (
            <p className={cn("rounded-lg p-2.5 text-sm tabular", salary > 0 && toLiveOn < 0 ? "bg-destructive/10 text-destructive" : "bg-muted")}>
              <b>Heaviest month: {formatPeso(heaviest.total)}</b> in {monthLabel(heaviest.month)}, utang and bills together.
              {salary > 0 && (toLiveOn < 0 ? ` That is ${formatPeso(-toLiveOn)} more than your salary.` : ` ${formatPeso(toLiveOn)} of your salary is left to live on.`)}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Extra starts next month. Before you pay ahead, check the lender&apos;s app: some take part of the fee off, others don&apos;t. Bulsa doesn&apos;t count any savings.
            {debts.some((d) => d.revolving) && " Interest on credit lines isn't included, so those can take longer."}
          </p>
        </Card>

        <Collapsible summary="Month by month" className="order-last lg:order-none">
          <ul className="grid gap-3 text-sm">
            {plan.months.filter((m) => m.paid > 0).slice(0, 60).map((m) => (
              <li key={m.month} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">
                  {monthLabel(m.month)}
                  {m.cleared.length > 0 && <span className="block text-xs text-muted-foreground">Clears {m.cleared.map((id) => names.get(id)).join(", ")}</span>}
                </span>
                <span className="font-semibold tabular">{formatPeso(m.paid)}</span>
              </li>
            ))}
          </ul>
          {plan.months.length > 61 && <p className="mt-3 text-xs text-muted-foreground">Only the first 5 years are listed.</p>}
        </Collapsible>
      </div>
    </div>
  );
}
