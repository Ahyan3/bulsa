import { ConfirmButton } from "@/components/confirm-button";
import { RelativeDue } from "@/components/due-badge";
import { BrandLogo } from "@/components/brand-logo";
import { WalletPicker } from "@/components/wallet-picker";
import { must } from "@/lib/errors";
import { LoadedAt } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { centavosToInput, formatPeso } from "@/lib/money";
import { daysText, formatDate, manilaToday, now, nextPayday } from "@/lib/dates";
import { DeleteForm } from "@/components/delete-form";
import { SwipeCard } from "@/components/swipe-card";
import { Badge, CARD, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { FormDialog, PageActions } from "@/components/modal";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import type { Allowance, Wallet } from "@/lib/types";
import { addAllowance, deleteAllowance, receiveAllowance, setAllowanceAuto, skipAllowance, updateAllowance } from "../actions";
import Link from "next/link";
import { TAP_TOP } from "@/lib/utils";
import { getActiveBills, getSettings, getUpcomingDues, payoutsPerMonth } from "@/lib/data";
import { billDues, billsInMonth } from "@/lib/bills";
import { amountOn, expectedPay } from "@/lib/ahead";
import { coverUntil, payCover, readJobs, type Job } from "@/lib/pay-jobs";
import { payProblems } from "@/lib/pay-check";
import { PayCover } from "@/components/pay-cover";
import { PayDays } from "@/components/pay-days";
import { PayWarnings } from "@/components/pay-warnings";
import { duesByMonth, monthLabel, suggestedAllowance } from "@/lib/budget";

export const metadata = { title: "Allowance" };

type Schedule = Allowance & { auto_amount: boolean };
type FieldProps = { wallets: Wallet[]; today: string; hasSalary: boolean; perPayout: number };

function AllowanceFields({ a, wallets, today, hasSalary, perPayout }: FieldProps & { a?: Schedule }) {
  return (
    <>
      <Label className="col-span-2">
        Name
        <Input name="name" defaultValue={a?.name ?? "Allowance"} />
      </Label>
      <Label className="col-span-2">
        Amount each payday (₱)
        <Input name="amount" inputMode="decimal" required defaultValue={a && centavosToInput(amountOn(a, a.next_date))} placeholder="2,500.00" className="tabular" />
      </Label>
      {/* A schedule into a hidden wallet has nothing picked, so saving can't move it without asking. */}
      <WalletPicker
        wallets={wallets}
        label="Goes into"
        defaultValue={wallets.find((w) => w.id === a?.wallet_id)?.id}
        placeholder={a && !wallets.some((w) => w.id === a.wallet_id) ? "Choose…" : undefined}
        className="col-span-2"
      />
      <PayDays days={a?.schedule_days} next={a?.next_date} today={today} />
      {hasSalary && (
        <label className="col-span-2 flex items-center gap-2 text-sm">
          <input type="hidden" name="has_auto" value="1" />
          <input type="checkbox" name="auto_amount" defaultChecked={a?.auto_amount ?? true} className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
          Adjust to my salary each payout (now {formatPeso(perPayout)})
        </label>
      )}
    </>
  );
}

function EditAllowance({ a, ...props }: FieldProps & { a: Schedule }) {
  return (
    <ActionForm action={updateAllowance} success="Schedule saved" className="grid grid-cols-2 gap-3">
      <input type="hidden" name="id" value={a.id} />
      <input type="hidden" name="old_next_date" value={a.next_date} />
      <input type="hidden" name="next_amount_from" value={a.next_amount_from ?? ""} />
      <AllowanceFields key={`${a.schedule_days}-${a.next_date}-${amountOn(a, a.next_date)}-${a.auto_amount}`} a={a} {...props} />
      <SubmitButton className="col-span-2">Save</SubmitButton>
    </ActionForm>
  );
}

export default async function AllowancePage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [allowRes, walletRes, settings, dues, bills, jobsRes] = await Promise.all([
    supabase.from("allowances").select("id,wallet_id,name,amount_centavos,schedule_days,next_date,auto_amount,next_amount_centavos,next_amount_from").order("next_date"),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
    getSettings(supabase),
    getUpcomingDues(supabase),
    getActiveBills(supabase),
    supabase.from("settings").select("pay_jobs").maybeSingle(),
  ]);
  const allowances = (must(allowRes) ?? []) as Schedule[];
  const wallets = (must(walletRes) ?? []) as Wallet[];
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));
  const walletById = new Map(wallets.map((w) => [w.id, w]));
  const hasSalary = settings.monthly_salary_centavos > 0;
  const month = today.slice(0, 7);
  const monthDues = (duesByMonth(dues).get(month) ?? 0) + billsInMonth(bills, month);
  const { perPayout } = suggestedAllowance(settings, monthDues, payoutsPerMonth(allowances) || 2);
  // Usually a schedule that was added twice. A peso over is only rounding.
  const fixed = allowances.filter((a) => !a.auto_amount);
  const scheduled = fixed.reduce((s, a) => s + amountOn(a, today) * a.schedule_days.length, 0);
  // For the offer to combine schedules: what one payday pays, by schedule.
  const payAmounts = Object.fromEntries(allowances.map((a) => [a.id, a.auto_amount && hasSalary ? perPayout : amountOn(a, a.next_date)]));
  const fieldProps = { wallets, today, hasSalary, perPayout };

  const problems = payProblems(allowances);
  // Without the column yet (an older database), what each pay covers just isn't shown.
  const jobs = jobsRes.error ? null : readJobs(jobsRes.data?.pay_jobs);
  const until = coverUntil(today);
  const owed: Job[] = [
    ...dues.map((d) => ({ bill: null, name: "Utang", date: d.due_date, amount: d.amount_centavos })),
    ...bills.flatMap((b) => billDues(b, until, today).map((d) => ({ bill: b.id, name: b.name, date: d.date, amount: b.amount_centavos }))),
  ].filter((d) => d.date <= until);
  // With a wrong date or a pay entered twice, the amounts would be wrong too.
  const wrong = problems.some((p) => p.kind === "off" || (p.kind === "twice" && p.wrong));
  const covers =
    jobs && allowances.length && owed.length && !wrong
      ? payCover({
          allowances,
          pays: expectedPay({ salary: settings.monthly_salary_centavos, change: settings.pay_change, allowances }, until, today),
          jobs,
          owed,
          balance: wallets.reduce((s, w) => s + w.balance_centavos, 0) - settings.savings_buffer_centavos,
          today,
        })
      : null;

  return (
    <div className="relative grid gap-4 lg:grid-cols-[repeat(auto-fill,minmax(24rem,1fr))]">
      <LoadedAt at={now()} />
      <header className="lg:col-span-full lg:mb-2 lg:pr-60">
        <h1 className="text-2xl font-bold tracking-tight">Allowance</h1>
        <p className="text-sm text-muted-foreground">Tap Received when it lands. It goes into the wallet and the next date moves forward.</p>
      </header>

      <PayWarnings problems={problems} fix amounts={payAmounts} className="lg:col-span-full" />

      {allowances.map((a) => (
        <SwipeCard
          key={a.id}
          name={a.name}
          fill
          className={CARD}
          start={[
            { label: "Edit", icon: "edit", title: `Edit ${a.name}`, body: <EditAllowance a={a} {...fieldProps} /> },
            {
              label: "Delete",
              icon: "delete",
              title: `Delete ${a.name}?`,
              body: (
                <DeleteForm action={deleteAllowance} id={a.id} success="Schedule removed" button="Delete schedule">
                  Only the schedule goes. Money you already received stays in your wallet.
                </DeleteForm>
              ),
            },
          ]}
          end={[
            {
              label: "Skip",
              icon: "skip",
              title: "Skip this one?",
              body: (
                <ActionForm action={skipAllowance} className="grid gap-4">
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="next_date" value={a.next_date} />
                  <p className="text-sm text-muted-foreground">
                    For when {formatDate(a.next_date)} didn&apos;t come. Nothing is added to your wallet, and the next one is {formatDate(nextPayday(a.next_date, a.schedule_days), true)}.
                  </p>
                  <SubmitButton pendingText="Skipping…">Skip {formatDate(a.next_date)}</SubmitButton>
                </ActionForm>
              ),
            },
          ]}
        >
        <Card className="grid h-full content-start gap-3">
          <div className="flex items-start gap-3">
            {walletById.has(a.wallet_id) && (
              <BrandLogo name={walletById.get(a.wallet_id)!.name} cash={walletById.get(a.wallet_id)!.type === "cash"} />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{a.name}</p>
              <p className="flex h-5 items-center text-xs text-muted-foreground">
                <span className="truncate">Into {walletName.get(a.wallet_id) ?? "a hidden wallet"}</span>
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-lg font-semibold tabular">
                {formatPeso(a.auto_amount && hasSalary ? perPayout : amountOn(a, a.next_date))}
              </p>
              {/* Always one line, so every schedule is the same size. */}
              <p className="flex h-5 items-center justify-end text-xs text-muted-foreground tabular">
                {a.auto_amount && hasSalary ? (
                  <Badge tone="success">Auto from salary</Badge>
                ) : a.next_amount_from && a.next_amount_centavos != null && a.next_date < a.next_amount_from ? (
                  `${formatPeso(a.next_amount_centavos)} from ${monthLabel(a.next_amount_from.slice(0, 7))}`
                ) : (
                  "Each payday"
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className={`truncate text-sm ${a.next_date < today ? "text-destructive" : ""}`}>
                {formatDate(a.next_date)} · <RelativeDue date={a.next_date} today={today} />
              </p>
              <p className="truncate text-xs text-muted-foreground">Every {daysText(a.schedule_days)}</p>
            </div>
            <ActionForm action={receiveAllowance} success={`${a.name} added to ${walletName.get(a.wallet_id) ?? "your wallet"}`}>
              <input type="hidden" name="id" value={a.id} />
              <input type="hidden" name="next_date" value={a.next_date} />
              <SubmitButton pendingText="Adding…">Received</SubmitButton>
            </ActionForm>
          </div>
          {/* On phones these are behind a swipe, or a tap on the card. */}
          <div className="contents lg:flex lg:flex-wrap lg:gap-x-6 lg:border-t lg:border-border lg:pt-2">
            <FormDialog label="Edit or remove" title={a.name} variant="link" className={TAP_TOP}>
              <EditAllowance a={a} {...fieldProps} />
              <ActionForm action={deleteAllowance} success="Schedule removed" className="mt-4 border-t border-border pt-3">
                <input type="hidden" name="id" value={a.id} />
                <ConfirmButton confirm="Tap again to remove">Remove schedule</ConfirmButton>
              </ActionForm>
            </FormDialog>
            {hasSalary && (
              <div className="hidden lg:block">
                <ActionForm action={setAllowanceAuto} success="Allowance updated">
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="auto" value={a.auto_amount ? "false" : "true"} />
                  <button className="min-h-9 text-sm font-medium text-primary hover:underline">
                    {a.auto_amount ? "Use a fixed amount" : `Adjust to salary (${formatPeso(perPayout)})`}
                  </button>
                </ActionForm>
              </div>
            )}
          </div>
        </Card>
        </SwipeCard>
      ))}

      <PageActions>
      <FormDialog label="Add allowance schedule" primary>
        {wallets.length === 0 ? (
          <p className="text-sm text-muted-foreground"><Link href="/wallets" className="text-primary underline">Add a wallet</Link> first, so the allowance has somewhere to go.</p>
        ) : (
          <ActionForm action={addAllowance} resetOnSuccess success="Schedule added" className="grid grid-cols-2 gap-3">
            <AllowanceFields {...fieldProps} />
            <SubmitButton className="col-span-2">Add schedule</SubmitButton>
          </ActionForm>
        )}
      </FormDialog>
      </PageActions>

      {jobs && covers && (
        <PayCover covers={covers} jobs={jobs} bills={bills} days={[...new Set(allowances.flatMap((a) => a.schedule_days))].sort((a, b) => a - b)} />
      )}

      {hasSalary && scheduled > settings.monthly_salary_centavos + 100 && (
        <Card className="bg-amber-500/15 text-sm lg:col-span-full">
          Your schedules add up to {formatPeso(scheduled)} a month, more than your {formatPeso(settings.monthly_salary_centavos)} salary. If one is there twice, remove it. For later months, Bulsa counts only your salary.
        </Card>
      )}

      <Card className="text-sm lg:col-span-full">
        {hasSalary ? (
          <p>
            Salary {formatPeso(settings.monthly_salary_centavos)} · utang cap {settings.utang_cap_percent}% · savings {settings.savings_percent}%.{" "}
            {settings.pay_change && `${formatPeso(settings.pay_change.salary)} from ${monthLabel(settings.pay_change.from.slice(0, 7))}. `}
            <Link href="/profile" className="text-primary underline">Change in Profile</Link>
          </p>
        ) : (
          <p>
            Set your monthly salary in <Link href="/profile" className="text-primary underline">Profile</Link> and your allowance can adjust to it.
          </p>
        )}
      </Card>
    </div>
  );
}
