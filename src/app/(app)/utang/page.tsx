import Link from "next/link";
import { ConfirmButton } from "@/components/confirm-button";
import { BrandLogo } from "@/components/brand-logo";
import { LogoPicker } from "@/components/logo-picker";
import { must } from "@/lib/errors";
import { ImageAutofill } from "@/components/image-autofill";
import { LoadedAt } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { centavosToInput, formatPeso } from "@/lib/money";
import { addDays, formatDate, manilaToday, now } from "@/lib/dates";
import { DeleteForm } from "@/components/delete-form";
import { PayForm } from "@/components/pay-form";
import { SwipeCard } from "@/components/swipe-card";
import { DELETE_UTANG_NOTE, RenameUtangForm } from "@/components/utang-forms";
import { Badge, CARD, Card, Progress, Steps } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Choices } from "@/components/choices";
import { Collapsible } from "@/components/collapsible";
import { FormDialog, PageActions } from "@/components/modal";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { FREQUENCY_LABEL, type CreditLine, type Lender, type Wallet } from "@/lib/types";
import { LenderCard } from "@/components/lender-account";
import { CreditLines } from "@/components/credit-lines";
import { addDefaultLenders, addLender, createUtang, deleteLender, deleteUtang, setLenderLimit } from "../actions";
import { availableCredit, lendersOwed } from "@/lib/credit";
import { getActiveBills, getSettings } from "@/lib/data";
import { billDues, nextBillDate } from "@/lib/bills";
import { utangCap, type Due } from "@/lib/budget";
import { lastDueDate, planDebts } from "@/lib/plan";
import { LoanFinder } from "@/components/loan-finder";
import { fromLoanRecord, ratesFromLoans, type LoanRecord } from "@/lib/suggest";

export const metadata = { title: "Utang" };

type Row = {
  id: string;
  lender_id: string;
  title: string;
  principal_centavos: number;
  start_date: string;
  first_due_date: string;
  total_payable_centavos: number;
  installment_count: number;
  frequency: keyof typeof FREQUENCY_LABEL;
  status: "active" | "paid_off";
  monthly_bills: boolean;
  lender: { name: string } | null;
  installments: { id: string; seq: number; amount_centavos: number; status: string; due_date: string }[];
};

export default async function UtangPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [utangRes, lenderRes, creditRes, walletRes, settings, bills, loanRes] = await Promise.all([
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
    getActiveBills(supabase),
    supabase.from("paylater_purchases").select("amount_centavos,total_centavos,months,bought_on,first_due_date,utang:utangs(lender_id)"),
  ]);
  const creditLines = (must(creditRes) ?? []) as CreditLine[];
  const wallets = (must(walletRes) ?? []) as Wallet[];
  const rows = (must(utangRes) ?? []) as unknown as Row[];
  const lenders = (must(lenderRes) ?? []) as Lender[];

  const active = rows.filter((r) => r.status === "active");
  const done = rows.filter((r) => r.status === "paid_off");
  const left = (r: Row) => r.installments.filter((i) => i.status !== "paid").reduce((s, i) => s + i.amount_centavos, 0);
  const credit = availableCredit(
    lenders.map((l) => ({ ...l, credit_limit_centavos: l.credit_limit_centavos ?? null })),
    active.map((r) => ({ lender_id: r.lender_id, installments: r.installments })),
    creditLines,
  );
  const available = new Map(credit.rows.map((r) => [r.id, r.available]));
  const rates = ratesFromLoans([
    ...rows.filter((r) => !r.monthly_bills),
    ...((must(loanRes) ?? []) as unknown as LoanRecord[]).map(fromLoanRecord),
  ]);
  const upcoming: Due[] = [
    ...active.flatMap((r) => r.installments.filter((i) => i.status !== "paid")),
    ...creditLines.filter((c) => c.min_due_centavos > 0).map((c) => ({ due_date: c.next_due_date, amount_centavos: c.min_due_centavos })),
  ].map((d) => ({ due_date: d.due_date, amount_centavos: d.amount_centavos }));
  // Bills can go on for years; two years ahead covers the longest loan on offer.
  const upcomingBills: Due[] = bills.flatMap((b) =>
    billDues(b, nextBillDate(today, 31, 25)).map((d) => ({ due_date: d.date, amount_centavos: b.amount_centavos })),
  );
  const owed = lendersOwed(active, creditLines);
  const debtFree = lastDueDate(planDebts(active, creditLines.map((c) => ({ ...c, lender: null }))), today);
  const totalLeft = active.reduce((s, r) => s + left(r), 0) + creditLines.reduce((s, c) => s + c.balance_centavos, 0);

  return (
    <div className="relative grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
      <LoadedAt at={now()} />
      <header className="lg:col-span-2">
        <h1 className="text-2xl font-bold tracking-tight">Utang</h1>
        <p className="text-sm text-muted-foreground tabular">{totalLeft > 0 ? `${formatPeso(totalLeft)} left to pay` : "Nothing left to pay"}</p>
      </header>

      <PageActions>
      {lenders.length > 0 && (
        <FormDialog label="Need a loan? Find the best app" title="Find the best loan" worksOffline>
          <LoanFinder
            lenders={lenders.map((l) => ({ id: l.id, name: l.name, kind: l.kind, available: available.get(l.id) ?? null, known: rates.get(l.id) }))}
            dues={upcoming}
            bills={upcomingBills}
            today={today}
            cap={utangCap(settings)}
            capPercent={settings.utang_cap_percent}
            salary={settings.monthly_salary_centavos}
            payChange={settings.pay_change}
          />
        </FormDialog>
      )}
      <FormDialog label="Add utang" primary>
        {lenders.length === 0 ? (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">
              Start with the usual lenders: TikTok, SPayLater, GCash, Maya, JuanHand, BillEase and Mr. Cash. You can remove any you don&apos;t use.
            </p>
            <ActionForm action={addDefaultLenders} success="Lenders added">
              <SubmitButton className="w-full">Add usual lenders</SubmitButton>
            </ActionForm>
          </div>
        ) : (
          <ActionForm action={createUtang} className="grid grid-cols-2 gap-3">
            <ImageAutofill kind="utang" />
            <LogoPicker
              name="lender_id"
              label="Lender"
              placeholder="Choose…"
              options={lenders.map((l) => ({ value: l.id, label: l.name, hidden: owed.has(l.id) }))}
              hiddenLabel="Show lenders I already owe"
              className="col-span-2"
            />
            <Label className="col-span-2">
              What is it for
              <Input name="title" required maxLength={100} placeholder="Earbuds order, GLoan Dec" />
            </Label>
            <Label>
              Borrowed (₱)
              <Input name="principal" inputMode="decimal" required placeholder="3,000.00" className="tabular" />
            </Label>
            <Label>
              Total to pay (₱)
              <Input name="total" inputMode="decimal" required placeholder="3,420.00" className="tabular" />
            </Label>
            <Choices
              name="frequency"
              label="Pay every"
              defaultValue="monthly"
              options={[{ value: "monthly", label: "Month" }, { value: "15d", label: "15 days" }, { value: "30d", label: "30 days" }]}
              className="col-span-2"
            />
            <Label className="col-span-2">
              Installments
              <Input name="count" type="number" inputMode="numeric" min={1} max={120} defaultValue={3} required />
            </Label>
            <Label>
              Borrowed on
              <Input name="start_date" type="date" defaultValue={today} required />
            </Label>
            <Label>
              First due date
              <Input name="first_due_date" type="date" required />
            </Label>
            <p className="col-span-2 text-xs text-muted-foreground">
              Copy what the lender&apos;s app shows. The total is split evenly, and the last installment takes any extra centavos.
            </p>
            {settings.monthly_salary_centavos > 0 && (
              <label className="col-span-2 flex items-center gap-2 text-sm">
                <input type="checkbox" name="over_cap_ok" className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
                Add anyway if it goes over my {formatPeso(utangCap(settings))} monthly cap
              </label>
            )}
            <SubmitButton className="col-span-2">Add utang</SubmitButton>
          </ActionForm>
        )}
      </FormDialog>
      </PageActions>

      {totalLeft > 0 && (
        <Link href="/utang/plan" className="lg:col-span-2">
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

      <div className="grid gap-2 empty:hidden lg:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] lg:gap-4">
        {active.length === 0 && lenders.length > 0 && (
          <Card className="text-sm text-muted-foreground">
            {done.length > 0 ? "All paid off. Nice." : "No loans or installments yet. Open Add utang to log one."}
          </Card>
        )}
        {active.map((r) => {
          if (r.monthly_bills) return <LenderCard key={r.id} id={r.id} name={r.lender?.name ?? r.title} bills={r.installments} wallets={wallets} today={today} />;
          const paid = r.installments.filter((i) => i.status === "paid").length;
          const next = r.installments.filter((i) => i.status !== "paid").sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
          const nextDue = next?.due_date;
          return (
            <SwipeCard
              key={r.id}
              name={r.title}
              className={CARD}
              start={[
                { label: "Edit", icon: "edit", title: "Rename", body: <RenameUtangForm id={r.id} title={r.title} /> },
                {
                  label: "Delete",
                  icon: "delete",
                  title: `Delete ${r.title}?`,
                  body: <DeleteForm action={deleteUtang} id={r.id} button="Delete utang">{DELETE_UTANG_NOTE}</DeleteForm>,
                },
              ]}
              end={
                next && wallets.length > 0
                  ? [
                      {
                        label: "Pay",
                        icon: "pay",
                        title: `Pay ${r.title}`,
                        body: (
                          <div className="grid gap-3">
                            <p className="text-sm text-muted-foreground tabular">
                              {next.seq} of {r.installment_count}, {formatPeso(next.amount_centavos)}, due {formatDate(next.due_date, true)}
                            </p>
                            <PayForm key={next.id} id={next.id} amount={next.amount_centavos} title={r.title} wallets={wallets} />
                          </div>
                        ),
                      },
                    ]
                  : []
              }
            >
            <Link href={`/utang/${r.id}`} className="block max-lg:-outline-offset-2">
              <Card className="grid gap-2 hover:bg-muted/40">
                <div className="flex items-center gap-3">
                  <BrandLogo name={r.lender?.name ?? r.title} />
                  <div className="grid min-w-0 flex-1 gap-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="truncate font-medium">{r.title}</p>
                      <p className="font-semibold tabular">{formatPeso(left(r))}</p>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <p className="truncate text-xs text-muted-foreground">
                        {r.lender?.name} · {FREQUENCY_LABEL[r.frequency]}
                      </p>
                      {nextDue && (
                        <Badge tone={nextDue < today ? "danger" : nextDue <= addDays(today, 3) ? "warn" : "default"}>
                          {nextDue < today ? "Late" : "Next"} · {formatDate(nextDue)}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                <Steps paid={paid} total={r.installment_count} />
                <p className="text-xs text-muted-foreground">
                  {paid} of {r.installment_count} paid · total {formatPeso(r.total_payable_centavos)}
                </p>
              </Card>
            </Link>
            </SwipeCard>
          );
        })}
      </div>

      <div className="contents lg:grid lg:grid-cols-1 lg:gap-6 lg:col-start-2">
      <CreditLines lines={creditLines} lenders={lenders} owed={owed} wallets={wallets} today={today} />

      {lenders.length > 0 && (
        <section id="available" className="grid scroll-mt-4 gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">Available credit</h2>
            {credit.tracked > 0 && <span className="text-sm text-muted-foreground tabular">{formatPeso(credit.available)} left</span>}
          </div>
          {credit.tracked > 0 && (
            <Card className="grid gap-4">
              {credit.rows.map(
                (r) =>
                  r.limit != null && (
                    <div key={r.id} className="grid gap-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                        <span className="flex min-w-0 items-center gap-2 font-medium">
                          <BrandLogo name={r.name} size="sm" />
                          <span className="truncate">{r.name}</span>
                        </span>
                        <span className="tabular">
                          <b>{formatPeso(r.available ?? 0)}</b> <span className="text-muted-foreground">of {formatPeso(r.limit)}</span>
                        </span>
                      </div>
                      <Progress value={r.limit > 0 ? (r.used / r.limit) * 100 : 0} over />
                    </div>
                  ),
              )}
            </Card>
          )}
          <FormDialog label={credit.tracked > 0 ? "Change limits" : "Set your credit limits"} stay edits>
            <p className="mb-3 text-xs text-muted-foreground">
              Enter the limit or loan offer each app shows. Bulsa takes off what you still owe. Leave it blank to skip a lender.
            </p>
            <div className="grid gap-3">
              {lenders.map((l) => (
                <ActionForm key={l.id} action={setLenderLimit} success={`${l.name} limit saved`}>
                  <input type="hidden" name="id" value={l.id} />
                  <Label>
                    <span className="flex items-center gap-2">
                      <BrandLogo name={l.name} size="sm" />
                      {l.name}
                    </span>
                    <span className="flex gap-2">
                      <Input
                        name="limit"
                        inputMode="decimal"
                        placeholder="Limit (₱)"
                        defaultValue={l.credit_limit_centavos != null ? centavosToInput(l.credit_limit_centavos) : ""}
                        className="font-normal tabular"
                        key={String(l.credit_limit_centavos)}
                      />
                      <SubmitButton variant="outline">Save</SubmitButton>
                    </span>
                  </Label>
                </ActionForm>
              ))}
            </div>
          </FormDialog>
        </section>
      )}

      {done.length > 0 && (
        <Collapsible summary={`Paid off (${done.length})`}>
          <ul className="grid gap-2 text-sm">
            {done.map((r) => (
              <li key={r.id}>
                <Link href={`/utang/${r.id}`} className="flex min-h-9 items-center justify-between gap-3 hover:underline">
                  <span className="flex min-w-0 items-center gap-2">
                    <BrandLogo name={r.lender?.name ?? r.title} size="sm" />
                    <span className="truncate">{r.title}</span>
                  </span>
                  <span className="tabular text-muted-foreground">{formatPeso(r.total_payable_centavos)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Collapsible>
      )}

      {lenders.length > 0 && (
        <Collapsible summary={`Lenders (${lenders.length})`}>
          <ul className="mb-4 grid gap-1 text-sm">
            {lenders.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <BrandLogo name={l.name} size="sm" />
                  <span className="truncate">{l.name}</span>
                </span>
                <ActionForm action={deleteLender} success={`${l.name} removed`}>
                  <input type="hidden" name="id" value={l.id} />
                  <ConfirmButton confirm="Tap again" aria-label={`Remove ${l.name}`}>Remove</ConfirmButton>
                </ActionForm>
              </li>
            ))}
          </ul>
          <FormDialog label="Add a lender" variant="link">
            <ActionForm action={addLender} resetOnSuccess success="Lender added" className="grid gap-3">
              <Label>
                Name
                <Input name="name" required maxLength={60} placeholder="Home Credit" />
              </Label>
              <Choices
                name="kind"
                label="Kind"
                defaultValue="bnpl"
                options={[{ value: "bnpl", label: "Pay later" }, { value: "cash_loan", label: "Cash loan" }, { value: "credit_line", label: "Credit line" }]}
              />
              <SubmitButton>Add lender</SubmitButton>
            </ActionForm>
          </FormDialog>
        </Collapsible>
      )}
      </div>
    </div>
  );
}
