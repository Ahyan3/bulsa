import Link from "next/link";
import { PlusMenu } from "@/components/add-menu";
import { AddBillForm, BillItem, FinishedBills, type BillPayment } from "@/components/bill-cards";
import { LoadedAt } from "@/components/connection";
import { AddCreditLine, CreditLineItem } from "@/components/credit-lines";
import { LoanFinder } from "@/components/loan-finder";
import { FormDialog, PageActions } from "@/components/modal";
import { PaymentsView } from "@/components/payments-view";
import { Card } from "@/components/ui/card";
import { AddUtangForm, UtangExtras, UtangItem, type UtangRow } from "@/components/utang-cards";
import { billDues, billPaymentsLeft, nextBillDate } from "@/lib/bills";
import type { Outlook } from "@/lib/borrow";
import { dueNow, monthLabel, utangCap, type Due } from "@/lib/budget";
import { availableCredit, lendersOwed } from "@/lib/credit";
import { getSettings, PAY_COLUMNS } from "@/lib/data";
import { formatDate, manilaToday, now } from "@/lib/dates";
import { must } from "@/lib/errors";
import { formatPeso } from "@/lib/money";
import { lastDueDate, planDebts } from "@/lib/plan";
import { fromLoanRecord, ratesFromLoans, type LoanRecord } from "@/lib/suggest";
import { createClient } from "@/lib/supabase/server";
import type { Bill, CreditLine, Lender, Wallet } from "@/lib/types";

export const metadata = { title: "Payments" };

// What each filter hides. The filter itself is in PaymentsView.
const NOT_IN_BILLS = "in-data-[show=bills]:hidden!";
const NOT_IN_UTANG = "in-data-[show=utang]:hidden!";
const NOT_IN_ALL = "in-data-[show=all]:hidden!";
const UTANG_ONLY = `${NOT_IN_ALL} ${NOT_IN_BILLS}`;
const BILLS_ONLY = `${NOT_IN_ALL} ${NOT_IN_UTANG}`;
const ALL_ONLY = `${NOT_IN_UTANG} ${NOT_IN_BILLS}`;

/** Utang, credit lines and bills in one list, soonest due first. Totals stay apart: a bill is never debt. */
export default async function PaymentsPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [utangRes, lenderRes, creditRes, walletRes, settings, loanRes, allowRes, billRes, payRes] = await Promise.all([
    supabase
      .from("utangs")
      .select(
        "id,lender_id,title,principal_centavos,start_date,first_due_date,total_payable_centavos,installment_count,frequency,status,monthly_bills,lender:lenders(name),installments(id,seq,amount_centavos,status,due_date)",
      )
      .order("status")
      .order("created_at", { ascending: false }),
    supabase.from("lenders").select("id,name,kind,credit_limit_centavos").order("name"),
    supabase.from("credit_lines").select("*").eq("archived", false).order("next_due_date"),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
    getSettings(supabase),
    supabase.from("paylater_purchases").select("amount_centavos,total_centavos,months,bought_on,first_due_date,utang:utangs(lender_id)"),
    supabase.from("allowances").select(PAY_COLUMNS),
    supabase
      .from("bills")
      .select("id,name,amount_centavos,interval_months,interval_days,due_day,next_due_date,payments_total,payments_made,spend_as")
      .order("next_due_date"),
    supabase
      .from("transactions")
      .select("id,bill_id,amount_centavos,occurred_on,wallet:wallets!transactions_wallet_id_fkey(name)")
      .not("bill_id", "is", null)
      .order("created_at", { ascending: false })
      .order("bill_due_date", { ascending: false }),
  ]);
  const creditLines = (must(creditRes) ?? []) as CreditLine[];
  const wallets = (must(walletRes) ?? []) as Wallet[];
  const utangs = (must(utangRes) ?? []) as unknown as UtangRow[];
  const lenders = (must(lenderRes) ?? []) as Lender[];
  const allBills = (must(billRes) ?? []) as Bill[];
  const billPayments = new Map<string, BillPayment[]>();
  for (const p of (must(payRes) ?? []) as unknown as BillPayment[]) billPayments.set(p.bill_id, [...(billPayments.get(p.bill_id) ?? []), p]);

  const active = utangs.filter((r) => r.status === "active");
  const paidOff = utangs.filter((r) => r.status === "paid_off");
  const bills = allBills.filter((b) => billPaymentsLeft(b) !== 0);
  const finished = allBills.filter((b) => billPaymentsLeft(b) === 0);

  const unpaid = active.flatMap((r) => r.installments.filter((i) => i.status !== "paid"));
  const utangLeft = [...unpaid.map((i) => i.amount_centavos), ...creditLines.map((c) => c.balance_centavos)].reduce((s, n) => s + n, 0);
  // This month's, or next month's once these are paid, like the card on Home.
  const month = today.slice(0, 7);
  const billsNow = dueNow([], bills.flatMap((b) => billDues(b, nextBillDate(today, 31, 1)).map((d) => ({ due_date: d.date, amount_centavos: b.amount_centavos }))), month);

  const credit = availableCredit(
    lenders.map((l) => ({ ...l, credit_limit_centavos: l.credit_limit_centavos ?? null })),
    active.map((r) => ({ lender_id: r.lender_id, installments: r.installments })),
    creditLines,
  );
  const available = new Map(credit.rows.map((r) => [r.id, r.available]));
  const rates = ratesFromLoans([
    ...utangs.filter((r) => !r.monthly_bills),
    ...((must(loanRes) ?? []) as unknown as LoanRecord[]).map(fromLoanRecord),
  ]);
  const upcoming: Due[] = [
    ...unpaid.map((i) => ({ due_date: i.due_date, amount_centavos: i.amount_centavos })),
    ...creditLines.filter((c) => c.min_due_centavos > 0).map((c) => ({ due_date: c.next_due_date, amount_centavos: c.min_due_centavos })),
  ];
  const outlook: Outlook = {
    balance: wallets.reduce((sum, w) => sum + w.balance_centavos, 0),
    buffer: settings.savings_buffer_centavos,
    salary: settings.monthly_salary_centavos,
    change: settings.pay_change,
    allowances: must(allowRes) ?? [],
    dues: upcoming,
    bills,
  };
  const cap = utangCap(settings);
  const owed = lendersOwed(active, creditLines);
  const debtFree = lastDueDate(planDebts(active, creditLines.map((c) => ({ ...c, lender: null }))), today);
  const lenderName = new Map(lenders.map((l) => [l.id, l.name]));

  // Soonest due first. What has nothing due goes last.
  const NEVER = "9999-12-31";
  const items = [
    ...active.map((r) => ({
      id: r.id,
      hide: NOT_IN_BILLS,
      due: r.installments.filter((i) => i.status !== "paid").map((i) => i.due_date).sort()[0] ?? NEVER,
      card: <UtangItem r={r} wallets={wallets} today={today} />,
    })),
    ...creditLines.map((c) => ({
      id: c.id,
      hide: NOT_IN_BILLS,
      due: c.min_due_centavos > 0 ? c.next_due_date : NEVER,
      card: <CreditLineItem c={c} lender={lenderName.get(c.lender_id)} wallets={wallets} today={today} />,
    })),
    ...bills.map((b) => ({
      id: b.id,
      hide: NOT_IN_UTANG,
      due: b.next_due_date,
      card: <BillItem b={b} payments={billPayments.get(b.id) ?? []} wallets={wallets} today={today} />,
    })),
  ].sort((a, b) => a.due.localeCompare(b.due));
  const noUtang = active.length === 0 && creditLines.length === 0;

  const utangLine = utangLeft > 0 ? `${formatPeso(utangLeft)} left to pay` : "Nothing left to pay";
  const billLine = billsNow.bills === 0 ? "Nothing due soon" : `${formatPeso(billsNow.bills)} ${billsNow.month === month ? "still due this month" : `due in ${monthLabel(billsNow.month)}`}`;

  return (
    <PaymentsView
      header={
        <>
          <LoadedAt at={now()} />
          <header>
            <h1 className="text-2xl font-bold tracking-tight">Payments</h1>
            <dl className="min-h-10 text-sm text-muted-foreground tabular">
              <div className={`flex gap-1.5 ${NOT_IN_BILLS}`}>
                <dt className={NOT_IN_UTANG}>Utang:</dt>
                <dd>{utangLine}</dd>
              </div>
              <div className={`flex gap-1.5 ${NOT_IN_UTANG}`}>
                <dt className={NOT_IN_BILLS}>Bills:</dt>
                <dd>{billLine}</dd>
              </div>
            </dl>
          </header>
        </>
      }
      actions={
        <>
          {lenders.length > 0 && (
            <div className={`contents ${UTANG_ONLY}`}>
              <PageActions>
                <FormDialog label="Need a loan? Find the best app" title="Find the best loan" worksOffline>
                  <LoanFinder
                    lenders={lenders.map((l) => ({ id: l.id, name: l.name, kind: l.kind, available: available.get(l.id) ?? null, known: rates.get(l.id) }))}
                    outlook={outlook}
                    today={today}
                    cap={cap}
                  />
                </FormDialog>
              </PageActions>
            </div>
          )}
          <PlusMenu
            label="Add utang or a bill"
            items={[
              { key: "bill", label: "Add bill", title: "Add bill", icon: "M20 11.5a8 8 0 1 0-2.3 6.1M20 5v6.5h-6.5M12 8v4.5l3 1.5", body: <AddBillForm /> },
              {
                key: "utang",
                label: "Add utang",
                title: "Add utang",
                icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
                body: <AddUtangForm lenders={lenders} owed={owed} outlook={outlook} cap={cap} today={today} />,
              },
            ]}
          />
        </>
      }
    >
      {utangLeft > 0 && (
        <Link href="/utang/plan" className={`lg:col-span-full ${UTANG_ONLY}`}>
          <Card className="flex items-center justify-between gap-3 hover:bg-muted/40">
            <span className="min-w-0">
              <span className="block font-medium">Debt-free plan</span>
              <span className="block text-xs text-muted-foreground">
                {debtFree ? `Debt-free by ${formatDate(debtFree, true)}. See how to finish sooner.` : "See what to clear first and how to finish."}
              </span>
            </span>
            <span aria-hidden className="text-muted-foreground">→</span>
          </Card>
        </Link>
      )}

      <div className="grid gap-2 lg:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] lg:gap-4">
        {items.length === 0 && (
          <Card className={`text-sm text-muted-foreground lg:col-span-full ${ALL_ONLY}`}>
            {paidOff.length + finished.length > 0 ? "Nothing left to pay. Nice." : "Nothing to pay yet. Tap + to add an utang or a bill."}
          </Card>
        )}
        {noUtang && (
          <Card className={`text-sm text-muted-foreground lg:col-span-full ${UTANG_ONLY}`}>
            {paidOff.length > 0 ? "All paid off. Nice." : "No loans or installments yet. Tap + to add one."}
          </Card>
        )}
        {bills.length === 0 && (
          <Card className={`text-sm text-muted-foreground lg:col-span-full ${BILLS_ONLY}`}>
            {finished.length > 0 ? "Every bill is finished. Nice." : "No bills yet. Tap + to add one, like a subscription or rent. It will count in Safe to spend and Next dues."}
          </Card>
        )}
        {items.map((i) => (
          <div key={i.id} id={i.id} className={`min-w-0 scroll-mt-4 ${i.hide}`}>
            {i.card}
          </div>
        ))}
        {finished.length > 0 && (
          <div className={`lg:col-span-full ${BILLS_ONLY}`}>
            <FinishedBills done={finished} payments={billPayments} />
          </div>
        )}
      </div>

      <div className={`grid gap-4 lg:gap-6 ${UTANG_ONLY}`}>
        <AddCreditLine lines={creditLines} lenders={lenders} owed={owed} />
        <UtangExtras lenders={lenders} credit={credit} done={paidOff} />
      </div>
    </PaymentsView>
  );
}
