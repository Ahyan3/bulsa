import Link from "next/link";
import { LoadedAt } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { BrandLogo } from "@/components/brand-logo";
import { must } from "@/lib/errors";
import { plural } from "@/lib/utils";
import { formatPeso } from "@/lib/money";
import { addDays, formatDate, manilaToday, now, nextPayday } from "@/lib/dates";
import { Card, CardTitle, DueBadge, Progress } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { receiveAllowance } from "./actions";
import { BillPayForm } from "@/components/bill-pay-form";
import { PayForm } from "@/components/pay-form";
import type { Allowance, CreditLine, Wallet } from "@/lib/types";
import { ActivityLine } from "@/components/activity-line";
import { MonthPager } from "@/components/month-pager";
import { MonthDues } from "@/components/month-dues";
import { AddMenu } from "@/components/add-menu";
import { SafeCard, type SafeLine } from "@/components/safe-card";
import { ShortPlan } from "@/components/short-plan";
import { PayWarnings } from "@/components/pay-warnings";
import { Warning } from "@/components/warning";
import { RelativeDue } from "@/components/due-badge";
import { ThemeQuickSwitch } from "@/components/theme-toggle";
import { getActiveBills, getSettings, payoutsPerMonth } from "@/lib/data";
import { billDues, billRepeat, billsInMonth, nextBillDate } from "@/lib/bills";
import { ACTIVITY_COLUMNS, type ActivityRow } from "@/lib/activity";
import { duesByMonth, groupByMonth, monthLabel, suggestedAllowance, utangCap, utangNow } from "@/lib/budget";
import { amountOn, expectedPay } from "@/lib/ahead";
import { payProblems } from "@/lib/pay-check";
import { dailyAverage } from "@/lib/spending";
import { emailProblem, type EmailStatus } from "@/lib/email-status";
import { projectMonths } from "@/lib/projection";
import { PickedMonthProvider } from "@/components/picked-month";
import { payLaterOptions } from "@/lib/paylater";
import { availableCredit, paidBack, type LenderCredit } from "@/lib/credit";

type DueRow = {
  id: string;
  due_date: string;
  amount_centavos: number;
  seq: number;
  utang: { id: string; title: string; installment_count: number; monthly_bills: boolean; lender: { name: string } | null } | null;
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
  const monthStart = `${today.slice(0, 7)}-01`;

  const [walletsRes, unpaidRes, allowRes, settings, creditRes, lenderRes, utangRes, bills, paidRes, spentRes, mailRes] = await Promise.all([
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").order("created_at"),
    supabase
      .from("installments")
      .select("id,due_date,amount_centavos,seq,utang:utangs(id,title,installment_count,monthly_bills,lender:lenders(name))")
      .eq("status", "upcoming")
      .order("due_date"),
    supabase.from("allowances").select("id,wallet_id,name,amount_centavos,schedule_days,next_date,auto_amount,next_amount_centavos,next_amount_from").order("next_date"),
    getSettings(supabase),
    supabase.from("credit_lines").select("*, lender:lenders(name)").eq("archived", false),
    supabase.from("lenders").select("id,name,kind,credit_limit_centavos"),
    supabase.from("utangs").select("lender_id,installments(amount_centavos,status,due_date)"),
    getActiveBills(supabase),
    // What was paid in the 3 months before this one.
    supabase
      .from("transactions")
      .select(ACTIVITY_COLUMNS)
      .eq("type", "payment")
      .gte("occurred_on", nextBillDate(monthStart, 1, -3))
      .lt("occurred_on", monthStart)
      .order("occurred_on", { ascending: false }),
    // What was spent lately. Pay-later buys come back as dues, so they aren't counted here.
    supabase.from("transactions").select("amount_centavos,occurred_on").eq("type", "expense").is("purchase_id", null).gte("occurred_on", addDays(today, -30)),
    supabase.rpc("email_status"),
  ]);
  // Only a warning, so Home still opens when this can't be read.
  const mailProblem = mailRes.error ? null : emailProblem(mailRes.data as EmailStatus | null, today);
  const creditLines = (must(creditRes) ?? []) as (CreditLine & { lender: { name: string } | null })[];

  const allWallets = (must(walletsRes) ?? []) as Wallet[];
  const wallets = allWallets.filter((w) => !w.archived);
  const walletById = new Map(allWallets.map((w) => [w.id, w]));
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
  // Everything taken off the balance to get safe to spend.
  const dueLines: SafeLine[] = [
    ...unpaid.filter((i) => i.due_date <= horizon).map((i) => ({ key: i.id, name: i.utang?.title ?? "Utang", date: i.due_date, amount: i.amount_centavos })),
    ...creditDue.map((c) => ({ key: c.id, name: `${c.name} minimum`, date: c.next_due_date, amount: c.min_due_centavos })),
    ...bills.flatMap((b) => billDues(b, horizon).map((d) => ({ key: `${b.id}-${d.date}`, name: b.name, date: d.date, amount: b.amount_centavos }))),
  ].sort((a, b) => a.date.localeCompare(b.date));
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

  // What to pay next: whatever is late or due soonest, up to three.
  const allDues = dueMonths.flatMap((m) => m.dues);
  const firstDate = allDues[0]?.date;
  const payNext = allDues.filter((d) => d.date < today || d.date === firstDate).slice(0, 3);

  // Swiping Pay next: months already paid on one side, months still to pay on the other.
  const paidMonths = groupByMonth(((must(paidRes) ?? []) as unknown as ActivityRow[]).map((t) => ({ date: t.occurred_on, amount: t.amount_centavos, t })));
  const lastShown = payNext.at(-1)?.date.slice(0, 7) ?? "";
  const alsoDue = allDues.filter((d) => d.date.slice(0, 7) <= lastShown && !payNext.includes(d));

  const month = today.slice(0, 7);
  const cap = utangCap(settings);
  const dues = [
    ...unpaid,
    ...creditLines.filter((c) => c.min_due_centavos > 0).map((c) => ({ due_date: c.next_due_date, amount_centavos: c.min_due_centavos })),
  ];
  const monthDues = duesByMonth(dues).get(month) ?? 0;
  // Same amount "Received" will add: auto allowances follow the salary, not the last saved amount.
  const { perPayout } = suggestedAllowance(settings, monthDues + billsInMonth(bills, month), payoutsPerMonth(allowances));
  const nextAmount =
    nextAllowance?.auto_amount && settings.monthly_salary_centavos > 0 ? perPayout : nextAllowance ? amountOn(nextAllowance, nextAllowance.next_date) : 0;
  const utangs = (must(utangRes) ?? []) as { lender_id: string; installments: { amount_centavos: number; status: string; due_date: string }[] }[];
  const back = paidBack(utangs);
  const lenders = (must(lenderRes) ?? []) as LenderCredit[];
  const credit = availableCredit(lenders, utangs, creditLines);
  const pay = { salary: settings.monthly_salary_centavos, change: settings.pay_change, allowances };
  const outlook = {
    balance: totalBalance,
    buffer,
    ...pay,
    allowances: allowances.map(({ amount_centavos, schedule_days, next_date, auto_amount, next_amount_centavos, next_amount_from }) => ({ amount_centavos, schedule_days, next_date, auto_amount, next_amount_centavos, next_amount_from })),
    dues: dues.map(({ due_date, amount_centavos }) => ({ due_date, amount_centavos })),
    bills,
  };
  const later = payLaterOptions({ lenders, utangs, lines: creditLines, outlook, cap, today });

  // What would be left at the end of each month in Dues by month. Tapping a bar shows it on the safe-to-spend card.
  const usual = dailyAverage(must(spentRes) ?? [], today);
  const pays = expectedPay(pay, `${dueMonths.at(-1)?.month ?? month}-31`, today);
  const dated = allDues.map(({ date, amount }) => ({ date, amount }));
  const projections = projectMonths({ balance: totalBalance, buffer, ...pay, dueMonths, today });

  const hasUtang = unpaid.length > 0 || creditLines.length > 0;
  const steps = [
    { done: wallets.length > 0, href: "/wallets", text: "Add your wallets and balances" },
    { done: hasUtang, href: "/utang", text: "Add each utang" },
    { done: allowances.length > 0, href: "/allowance", text: "Set your allowance schedule" },
  ];
  const starting = wallets.length === 0 || (!hasUtang && allowances.length === 0);

  type Due = (typeof allDues)[number];
  /** `pay`: with its pay button. The ones under Pay next leave it out of the month list. */
  const dueCard = ({ installment: i, line: c, bill: b, date }: Due, pay: boolean) =>
    i ? (
      <Card key={i.id} className="grid gap-3">
        <Link href={`/utang/${i.utang?.id}`}>
          <DueLines
            title={i.utang?.title ?? "Utang"}
            lender={i.utang?.lender?.name ?? i.utang?.title ?? "Utang"}
            detail={i.utang?.monthly_bills ? "Monthly bill" : `${i.seq}/${i.utang?.installment_count} · ${i.utang?.lender?.name ?? ""}`}
            amount={i.amount_centavos}
            date={i.due_date}
            today={today}
          />
        </Link>
        {pay && wallets.length > 0 && (
          <PayForm id={i.id} amount={i.amount_centavos} title={i.utang?.title ?? "utang"} wallets={wallets} />
        )}
      </Card>
    ) : c ? (
      <Link key={c.id} href="/utang#credit-lines">
        <Card className="hover:bg-muted/40">
          <DueLines title={c.name} lender={c.lender?.name ?? c.name} detail="Minimum due" amount={c.min_due_centavos} date={c.next_due_date} today={today} />
        </Card>
      </Link>
    ) : b ? (
      <Card key={`${b.id}-${date}`} className="grid gap-3">
        <Link href="/bills">
          <DueLines
            title={b.name}
            lender={b.name}
            detail={b.payments_total != null ? `${b.seq}/${b.payments_total} · Bill` : `${billRepeat(b)}${b.interval_days ? "" : " bill"}`}
            amount={b.amount_centavos}
            date={date}
            today={today}
          />
        </Link>
        {/* Paid in order, so only the next one can be paid. */}
        {pay && date === b.next_due_date && <BillPayForm bill={b} wallets={wallets} />}
      </Card>
    ) : null;

  return (
    <PickedMonthProvider projections={projections}>
    {/* The space at the end keeps the + button off the last card. */}
    <div className="relative grid gap-4 pb-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6">
      <LoadedAt at={now()} />
      {wallets.length > 0 && <AddMenu wallets={wallets} today={today} later={later} />}
      <header className="flex items-center justify-between lg:col-span-2">
        <h1 className="text-2xl font-bold tracking-tight">
          <span className="lg:hidden">Bulsa</span>
          <span className="hidden lg:inline">Home</span>
        </h1>
        {/* On a computer both are in the sidebar. */}
        <div className="flex items-center gap-1 lg:hidden">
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
        <Card className="lg:col-span-2">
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

      {mailProblem && (
        <Warning className="lg:col-span-2" title={mailProblem.title}>
          {mailProblem.text}
        </Warning>
      )}
      <PayWarnings problems={payProblems(allowances)} className="lg:col-span-2" />

      <div className="contents lg:grid lg:grid-cols-1 lg:gap-6">
      {wallets.length > 0 && (
        <SafeCard
          utang={utangNow(dues, month)}
          balance={totalBalance}
          lines={dueLines}
          buffer={buffer}
          until={horizon}
          payday={nextAllowance != null}
          today={today}
          hasPay={settings.monthly_salary_centavos > 0 || allowances.length > 0}
          creditLines={creditLines.some((c) => c.min_due_centavos > 0)}
          pays={pays}
          dues={dated}
        />
      )}
      {wallets.length > 0 && nextAllowance && <ShortPlan balance={totalBalance - buffer} pays={pays} dues={dated} today={today} usual={usual} />}

      {payNext.length > 0 && (
        <MonthPager
          home="now"
          pages={[
            ...paidMonths.map((m) => ({
              key: `paid-${m.month}`,
              title: `Paid in ${monthLabel(m.month)}`,
              total: formatPeso(m.total),
              content: (
                <Card className="divide-y divide-border py-0">
                  {m.dues.map(({ t }) => (
                    <ActivityLine key={t.id} t={t} wallets={walletById} date={formatDate(t.occurred_on)} />
                  ))}
                </Card>
              ),
            })),
            {
              key: "now",
              title: "Pay next",
              content: (
                <div className="grid gap-2 lg:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] lg:items-start">
                  {payNext.map((d) => dueCard(d, true))}
                  {alsoDue.length > 0 && (
                    <a href="#dues-by-month" className="flex min-h-9 items-center px-1 text-sm text-muted-foreground tabular lg:col-span-full">
                      {plural(alsoDue.length, "more payment")} in {monthLabel(lastShown)}, {formatPeso(alsoDue.reduce((s, d) => s + d.amount, 0))}
                    </a>
                  )}
                </div>
              ),
            },
            ...dueMonths
              .filter((m) => m.month > lastShown)
              .map((m) => ({
                key: m.month,
                title: `Due in ${monthLabel(m.month)}`,
                total: formatPeso(m.total),
                content: <div className="grid gap-2 lg:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] lg:items-start">{m.dues.map((d) => dueCard(d, false))}</div>,
              })),
          ]}
        />
      )}

      <section id="dues-by-month" className="grid scroll-mt-4 gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">Dues by month</h2>
          <Link href="/utang" className="-my-2 py-2 text-sm font-medium text-primary">All utang</Link>
        </div>
        {dueMonths.length === 0 ? (
          <Card className="text-sm text-muted-foreground">Nothing due. Nice.</Card>
        ) : (
          <MonthDues
            salary={settings.monthly_salary_centavos}
            payChange={settings.pay_change}
            cap={cap}
            capPercent={settings.utang_cap_percent}
            months={dueMonths.map((m) => ({
              month: m.month,
              total: m.total,
              utang: m.dues.reduce((s, d) => s + (d.bill ? 0 : d.amount), 0),
              count: m.dues.length,
              list: m.dues.map((d) => dueCard(d, !payNext.includes(d))),
            }))}
          />
        )}
      </section>
      </div>

      <div className="contents lg:grid lg:grid-cols-1 lg:gap-6">
      {wallets.length > 0 && (
        <section className="grid gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">Wallets <span className="font-normal text-muted-foreground tabular">{formatPeso(totalBalance)}</span></h2>
            <Link href="/wallets" className="-my-2 py-2 text-sm font-medium text-primary">Dashboard</Link>
          </div>
          <ul aria-label="Wallets" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 lg:mx-0 lg:grid lg:grid-cols-1 lg:overflow-visible lg:p-0">
            {wallets.map((w) => (
              <li key={w.id} className="shrink-0">
                <Link href={`/wallets#${w.id}`} className="press flex items-center gap-2 rounded-xl border border-border bg-card py-2 pl-2 pr-3 shadow-sm hover:bg-muted/40 lg:gap-3 lg:pr-4">
                  <BrandLogo name={w.name} cash={w.type === "cash"} />
                  <span className="grid lg:flex lg:min-w-0 lg:flex-1 lg:items-center lg:justify-between lg:gap-3">
                    <span className="max-w-32 truncate text-xs text-muted-foreground lg:text-sm lg:font-medium lg:text-foreground">{w.name}</span>
                    <span className="text-sm font-semibold tabular">{formatPeso(w.balance_centavos)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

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
                {nextAllowance.name} · {formatDate(nextAllowance.next_date)} · <RelativeDue date={nextAllowance.next_date} today={today} />
              </p>
            </div>
            <ActionForm action={receiveAllowance} success={`${nextAllowance.name} added to your wallet`}>
              <input type="hidden" name="id" value={nextAllowance.id} />
              <input type="hidden" name="next_date" value={nextAllowance.next_date} />
              <SubmitButton variant="outline" pendingText="Adding…">Received</SubmitButton>
            </ActionForm>
          </Card>
        ) : (
          <Link href="/allowance" className={buttonVariants({ variant: "outline" })}>Set up allowance</Link>
        )}
      </section>

      <div className="grid grid-cols-2 gap-4">
        <Card className={`p-3 ${credit.tracked > 0 ? "" : "col-span-2"}`}>
          <CardTitle>Utang left</CardTitle>
          <p className="text-lg font-semibold tabular">{formatPeso(utangLeft)}</p>
          <p className="text-xs text-muted-foreground">
            {late > 0 ? <span className="font-medium text-destructive">{plural(late, "late payment")}</span> : `${plural(unpaid.length, "payment")} left`}
          </p>
        </Card>
        {credit.tracked > 0 && (
          <Link href="/utang#available">
            <Card className="h-full p-3 hover:bg-muted/40">
              <CardTitle>Available credit</CardTitle>
              <p className="text-lg font-semibold tabular">{formatPeso(credit.available)}</p>
              <p className="text-xs text-muted-foreground">of {formatPeso(credit.limit)}</p>
            </Card>
          </Link>
        )}
      </div>

      {back.total > 0 && (
        <Link href={lastDue ? "/utang/plan" : "/utang"}>
          <Card className="grid gap-2 hover:bg-muted/40">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="font-medium">Paid back so far</span>
              <span className="text-muted-foreground tabular">{formatPeso(back.paid)} of {formatPeso(back.total)}</span>
            </div>
            <Progress value={(back.paid / back.total) * 100} />
            <p className="text-xs text-muted-foreground">
              {lastDue
                ? `${back.percent}% of your loans and installments. Last payment ${formatDate(lastDue, true)}. See your debt-free plan.`
                : "Every loan and installment is paid. Nice."}
            </p>
          </Card>
        </Link>
      )}
      </div>
    </div>
    </PickedMonthProvider>
  );
}
