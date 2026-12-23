import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { BrandLogo } from "@/components/brand-logo";
import { must } from "@/lib/errors";
import { plural } from "@/lib/utils";
import { formatPeso } from "@/lib/money";
import { addDays, formatDate, manilaToday, nextPayday, relativeDue } from "@/lib/dates";
import { Card, CardTitle, DueBadge, Progress } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { receiveAllowance } from "./actions";
import { BillPayForm } from "@/components/bill-pay-form";
import { PayForm } from "@/components/pay-form";
import type { Allowance, CreditLine, Wallet } from "@/lib/types";
import { FormDialog } from "@/components/modal";
import { CashForm } from "@/components/cash-forms";
import { ThemeQuickSwitch } from "@/components/theme-toggle";
import { getActiveBills, getSettings, payoutsPerMonth } from "@/lib/data";
import { billDues, billRepeat, billsInMonth, nextBillDate } from "@/lib/bills";
import { duesByMonth, groupByMonth, monthLabel, suggestedAllowance, utangCap } from "@/lib/budget";
import { availableCredit, paidBack, type LenderCredit } from "@/lib/credit";

type DueRow = {
  id: string;
  due_date: string;
  amount_centavos: number;
  seq: number;
  utang: { id: string; title: string; installment_count: number; lender: { name: string } | null } | null;
};

function DueLines({ title, lender, detail, amount, date, today }: { title: string; lender: string; detail: string; amount: number; date: string; today: string }) {
  return (
    <span className="flex items-center gap-3">
      <BrandLogo name={lender} />
      <span className="grid min-w-0 flex-1 gap-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate font-medium">{title}</span>
          <span className="font-semibold tabular">{formatPeso(amount)}</span>
        </span>
        <span className="flex items-center justify-between gap-3">
          <span className="truncate text-xs text-muted-foreground">{detail}</span>
          <DueBadge date={date} today={today} />
        </span>
      </span>
    </span>
  );
}

export default async function Dashboard() {
  const supabase = await createClient();
  const today = manilaToday();

  const [walletsRes, unpaidRes, allowRes, settings, creditRes, lenderRes, utangRes, bills] = await Promise.all([
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
    supabase
      .from("installments")
      .select("id,due_date,amount_centavos,seq,utang:utangs(id,title,installment_count,lender:lenders(name))")
      .eq("status", "upcoming")
      .order("due_date"),
    supabase.from("allowances").select("id,wallet_id,name,amount_centavos,schedule_days,next_date,auto_amount").order("next_date"),
    getSettings(supabase),
    supabase.from("credit_lines").select("*, lender:lenders(name)").eq("archived", false),
    supabase.from("lenders").select("id,name,kind,credit_limit_centavos"),
    supabase.from("utangs").select("lender_id,installments(amount_centavos,status)"),
    getActiveBills(supabase),
  ]);
  const creditLines = (must(creditRes) ?? []) as (CreditLine & { lender: { name: string } | null })[];

  const wallets = (must(walletsRes) ?? []) as Wallet[];
  const unpaid = (must(unpaidRes) ?? []) as unknown as DueRow[];
  const allowances = (must(allowRes) ?? []) as (Allowance & { auto_amount: boolean })[];
  const buffer = settings.savings_buffer_centavos;

  const totalBalance = wallets.reduce((s, w) => s + w.balance_centavos, 0);
  const creditOwed = creditLines.reduce((s, c) => s + c.balance_centavos, 0);
  const utangLeft = unpaid.reduce((s, i) => s + i.amount_centavos, 0) + creditOwed;
  const nextAllowance = allowances[0] ?? null;
  // An allowance that is due today or overdue isn't in a wallet yet, so budget up to the payday after it.
  const paydays = allowances.map((a) => (a.next_date > today ? a.next_date : nextPayday(today, a.schedule_days)));
  const horizon = paydays.length ? paydays.sort()[0] : addDays(today, 30);
  const creditDue = creditLines.filter((c) => c.min_due_centavos > 0 && c.next_due_date <= horizon);
  const dueBeforeSum =
    unpaid.filter((i) => i.due_date <= horizon).reduce((s, i) => s + i.amount_centavos, 0) +
    creditDue.reduce((s, c) => s + c.min_due_centavos, 0) +
    bills.reduce((s, b) => s + billDues(b, horizon).length * b.amount_centavos, 0);
  const safe = totalBalance - dueBeforeSum - buffer;
  const late =
    unpaid.filter((i) => i.due_date < today).length +
    creditLines.filter((c) => c.min_due_centavos > 0 && c.next_due_date < today).length;
  // Every unpaid installment, credit line minimum and bill, by month. Bills can go on for years, so they stop at
  // the last month with utang, or next month.
  const lastDue = unpaid.at(-1)?.due_date;
  const nextMonth = nextBillDate(today, 31, 1);
  const billsUntil = lastDue && lastDue > nextMonth ? nextBillDate(lastDue, 31, 0) : nextMonth;
  const dueMonths = groupByMonth([
    ...unpaid.map((i) => ({ date: i.due_date, amount: i.amount_centavos, installment: i, line: null, bill: null })),
    ...creditLines
      .filter((c) => c.min_due_centavos > 0)
      .map((c) => ({ date: c.next_due_date, amount: c.min_due_centavos, installment: null, line: c, bill: null })),
    ...bills.flatMap((b) =>
      billDues(b, billsUntil).map((d) => ({ date: d.date, amount: b.amount_centavos, installment: null, line: null, bill: { ...b, seq: d.seq } })),
    ),
  ]);

  const month = today.slice(0, 7);
  const cap = utangCap(settings);
  const monthDues = duesByMonth([
    ...unpaid,
    ...creditLines.filter((c) => c.min_due_centavos > 0).map((c) => ({ due_date: c.next_due_date, amount_centavos: c.min_due_centavos })),
  ]).get(month) ?? 0;
  // Same amount "Received" will add: auto allowances follow the salary, not the last saved amount.
  const { perPayout } = suggestedAllowance(settings, monthDues + billsInMonth(bills, month), payoutsPerMonth(allowances));
  const nextAmount =
    nextAllowance?.auto_amount && settings.monthly_salary_centavos > 0 ? perPayout : (nextAllowance?.amount_centavos ?? 0);
  const utangs = (must(utangRes) ?? []) as { lender_id: string; installments: { amount_centavos: number; status: string }[] }[];
  const back = paidBack(utangs);
  const credit = availableCredit(
    (must(lenderRes) ?? []) as LenderCredit[],
    utangs,
    creditLines,
  );

  const hasUtang = unpaid.length > 0 || creditLines.length > 0;
  const steps = [
    { done: wallets.length > 0, href: "/wallets", text: "Add your wallets and balances" },
    { done: hasUtang, href: "/utang", text: "Add each utang" },
    { done: allowances.length > 0, href: "/allowance", text: "Set your allowance schedule" },
  ];
  const starting = wallets.length === 0 || (!hasUtang && allowances.length === 0);

  return (
    <div className="grid gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Bulsa</h1>
        <div className="flex items-center gap-1">
          <ThemeQuickSwitch />
          <Link
            href="/profile"
            aria-label="Profile"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
          >
            {(settings.display_name || "Me").slice(0, 2).toUpperCase()}
          </Link>
        </div>
      </header>

      {starting && (
        <Card>
          <h2 className="font-semibold">Set up Bulsa</h2>
          <ol className="mt-1 divide-y divide-border text-sm">
            {steps.map((step, n) => (
              <li key={step.href}>
                <Link href={step.href} className="flex min-h-12 items-center gap-3">
                  <span
                    aria-hidden
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${step.done ? "bg-primary text-primary-foreground" : "bg-muted"}`}
                  >
                    {step.done ? "✓" : n + 1}
                  </span>
                  <span className={step.done ? "text-muted-foreground line-through" : "font-medium"}>{step.text}</span>
                  {step.done && <span className="sr-only">(done)</span>}
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {wallets.length > 0 && (
        <Card
          className={`grid gap-1 border-transparent ${safe < 0 ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"}`}
        >
          <p className="text-sm">
            {safe < 0 ? "Short" : "Safe to spend"} until {formatDate(horizon)}
          </p>
          <p className="text-4xl font-bold tracking-tight tabular">{formatPeso(Math.abs(safe))}</p>
          <p className="text-xs tabular">
            {formatPeso(totalBalance)} balance − {formatPeso(dueBeforeSum)} due
            {buffer > 0 ? ` − ${formatPeso(buffer)} buffer` : ""}
            {nextAllowance ? "" : " · no allowance set, so counting 30 days"}
          </p>
        </Card>
      )}

      {settings.monthly_salary_centavos > 0 && (
        <Link href="/profile">
          <Card className="grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="font-medium">Utang due this month</span>
              <span className={`tabular ${monthDues > cap ? "text-destructive font-semibold" : "text-muted-foreground"}`}>
                {formatPeso(monthDues)} of {formatPeso(cap)} cap
              </span>
            </div>
            <Progress value={cap > 0 ? (monthDues / cap) * 100 : 100} over />
            {monthDues > cap && <p className="text-xs text-destructive">Over your {settings.utang_cap_percent}% cap. Avoid new utang this month.</p>}
          </Card>
        </Link>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Card className="p-3">
          <CardTitle>Total balance</CardTitle>
          <p className="text-lg font-semibold tabular">{formatPeso(totalBalance)}</p>
          <p className="text-xs text-muted-foreground">{plural(wallets.length, "wallet")}</p>
        </Card>
        <Card className="p-3">
          <CardTitle>Utang left</CardTitle>
          <p className="text-lg font-semibold tabular">{formatPeso(utangLeft)}</p>
          <p className="text-xs text-muted-foreground">
            {late > 0 ? <span className="font-medium text-destructive">{plural(late, "late payment")}</span> : `${plural(unpaid.length, "payment")} left`}
          </p>
        </Card>
        {credit.tracked > 0 && (
          <Link href="/utang#available" className="col-span-2">
            <Card className="flex items-center justify-between gap-3">
              <div>
                <CardTitle>Available credit</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {formatPeso(credit.used)} used of {formatPeso(credit.limit)} · {plural(credit.tracked, "lender")}
                </p>
              </div>
              <p className="text-lg font-semibold tabular">{formatPeso(credit.available)}</p>
            </Card>
          </Link>
        )}
      </div>

      {wallets.length > 0 && (
        <ul aria-label="Wallets" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1">
          {wallets.map((w) => (
            <li key={w.id} className="shrink-0">
              <Link href="/wallets" className="press flex items-center gap-2 rounded-xl border border-border bg-card py-2 pl-2 pr-3 shadow-sm">
                <BrandLogo name={w.name} cash={w.type === "cash"} />
                <span className="grid">
                  <span className="max-w-32 truncate text-xs text-muted-foreground">{w.name}</span>
                  <span className="text-sm font-semibold tabular">{formatPeso(w.balance_centavos)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {back.total > 0 && (
        <Link href="/utang">
          <Card className="grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="font-medium">Paid back so far</span>
              <span className="text-muted-foreground tabular">{formatPeso(back.paid)} of {formatPeso(back.total)}</span>
            </div>
            <Progress value={(back.paid / back.total) * 100} />
            <p className="text-xs text-muted-foreground">
              {lastDue
                ? `${back.percent}% of your loans and installments. Last payment ${formatDate(lastDue, true)}.`
                : "Every loan and installment is paid. Nice."}
            </p>
          </Card>
        </Link>
      )}

      {wallets.length > 0 && (
        <FormDialog label="Log spending">
          <CashForm wallets={wallets} type="expense" today={today} />
        </FormDialog>
      )}

      <section className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Next dues</h2>
          <Link href="/utang" className="-my-2 py-2 text-sm font-medium text-primary">All utang</Link>
        </div>
        {dueMonths.length === 0 && <Card className="text-sm text-muted-foreground">Nothing due. Nice.</Card>}
        {dueMonths.map(({ month: m, total, dues }, n) => (
          // The two nearest months start open. Later ones show their total and open with a tap.
          <details key={m} open={n < 2} className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm">
              <span className="flex items-center gap-2">
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="m9 6 6 6-6 6" />
                </svg>
                <span className="font-semibold">{monthLabel(m)}</span>
                <span className="text-muted-foreground">{plural(dues.length, "payment")}</span>
              </span>
              <span className="font-semibold tabular">{formatPeso(total)}</span>
            </summary>
            <div className="grid gap-2 pb-2">
              {dues.map(({ installment: i, line: c, bill: b, date }) =>
                i ? (
                  <Card key={i.id} className="grid gap-3">
                    <Link href={`/utang/${i.utang?.id}`}>
                      <DueLines
                        title={i.utang?.title ?? "Utang"}
                        lender={i.utang?.lender?.name ?? i.utang?.title ?? "Utang"}
                        detail={`${i.seq}/${i.utang?.installment_count} · ${i.utang?.lender?.name ?? ""}`}
                        amount={i.amount_centavos}
                        date={i.due_date}
                        today={today}
                      />
                    </Link>
                    {wallets.length > 0 && (
                      <PayForm id={i.id} amount={i.amount_centavos} title={i.utang?.title ?? "utang"} wallets={wallets} />
                    )}
                  </Card>
                ) : c ? (
                  <Link key={c.id} href="/utang#credit-lines">
                    <Card>
                      <DueLines title={c.name} lender={c.lender?.name ?? c.name} detail="Minimum due" amount={c.min_due_centavos} date={c.next_due_date} today={today} />
                    </Card>
                  </Link>
                ) : b ? (
                  <Card key={`${b.id}-${date}`} className="grid gap-3">
                    <Link href="/bills">
                      <DueLines
                        title={b.name}
                        lender={b.name}
                        detail={b.payments_total != null ? `${b.seq}/${b.payments_total} · Bill` : `${billRepeat(b.interval_months)} bill`}
                        amount={b.amount_centavos}
                        date={date}
                        today={today}
                      />
                    </Link>
                    {/* Paid in order, so only the next one can be paid. */}
                    {date === b.next_due_date && <BillPayForm bill={b} wallets={wallets} />}
                  </Card>
                ) : null,
              )}
            </div>
          </details>
        ))}
      </section>

      <section className="grid gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Next allowance</h2>
          <Link href="/allowance" className="-my-2 py-2 text-sm font-medium text-primary">Manage</Link>
        </div>
        {nextAllowance ? (
          <Card className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold tabular">{formatPeso(nextAmount)}</p>
              <p className="text-xs text-muted-foreground">
                {nextAllowance.name} · {formatDate(nextAllowance.next_date)} · {relativeDue(nextAllowance.next_date, today)}
              </p>
            </div>
            <ActionForm action={receiveAllowance} success={`${nextAllowance.name} added to your wallet`}>
              <input type="hidden" name="id" value={nextAllowance.id} />
              <SubmitButton variant="outline" pendingText="Adding…">Received</SubmitButton>
            </ActionForm>
          </Card>
        ) : (
          <Link href="/allowance" className={buttonVariants({ variant: "outline" })}>Set up allowance</Link>
        )}
      </section>
    </div>
  );
}
