import Link from "next/link";
import { LoadedAt, NeedsInternet } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/errors";
import { centavosToInput, formatPeso } from "@/lib/money";
import { formatDate, manilaToday, now } from "@/lib/dates";
import { getActiveBills, getSettings, getUpcomingDues, payoutsPerMonth } from "@/lib/data";
import { billsInMonth, nextBillDate } from "@/lib/bills";
import { borrowingRoom, duesByMonth, monthLabel, savingsTarget, suggestedAllowance, utangCap } from "@/lib/budget";
import { Card, CardTitle, Progress } from "@/components/ui/card";
import { Input, Label, SELECT } from "@/components/ui/input";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { AppLock } from "@/components/app-lock";
import { YourData } from "@/components/your-data";
import { DeleteAccount } from "@/components/delete-account";
import { PasswordForm } from "@/components/password-form";
import { saveProfile, setEmailBackup, setEmailReminders, setPayChange } from "../actions";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const supabase = await createClient();
  const today = manilaToday();
  const month = today.slice(0, 7);
  const [{ data: claims }, settings, dues, bills, allowRes, remindRes] = await Promise.all([
    supabase.auth.getClaims(),
    getSettings(supabase),
    getUpcomingDues(supabase),
    getActiveBills(supabase),
    supabase.from("allowances").select("schedule_days"),
    supabase.from("settings").select("email_reminders,email_backup,backup_sent_on").maybeSingle(),
  ]);
  const email = (claims?.claims?.email as string | undefined) ?? "";
  const name = settings.display_name || email.split("@")[0] || "You";
  const mail = must(remindRes);
  const reminders = Boolean(mail?.email_reminders);
  const backup = Boolean(mail?.email_backup);
  const initials = name.slice(0, 2).toUpperCase();

  const salary = settings.monthly_salary_centavos;
  const months = Array.from({ length: 12 }, (_, n) => nextBillDate(`${month}-01`, 1, n + 1).slice(0, 7));
  const cap = utangCap(settings);
  const thisMonthDues = duesByMonth(dues).get(month) ?? 0;
  const thisMonthBills = billsInMonth(bills, month);
  const payouts = payoutsPerMonth(must(allowRes) ?? []) || 2;
  const { spendable, perPayout } = suggestedAllowance(settings, thisMonthDues + thisMonthBills, payouts);
  const room = borrowingRoom(settings, dues, month);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-6">
      <LoadedAt at={now()} />
      <header className="flex items-center gap-3 lg:col-span-2">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
          {initials}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight">{name}</h1>
          <p className="truncate text-sm text-muted-foreground">{email}</p>
        </div>
      </header>

      <div className="contents lg:grid lg:grid-cols-1 lg:gap-6">
      {salary > 0 && (
        <Card className="grid gap-3">
          <CardTitle>This month with your salary</CardTitle>
          <div className="grid gap-1">
            <div className="flex flex-wrap justify-between gap-x-3 text-sm">
              <span>Utang due in {new Intl.DateTimeFormat("en-PH", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`))}</span>
              <span className={`tabular font-medium ${cap > 0 && thisMonthDues > cap ? "text-destructive" : ""}`}>
                {formatPeso(thisMonthDues)}{cap > 0 && ` / ${formatPeso(cap)}`}
              </span>
            </div>
            {cap > 0 && <Progress value={(thisMonthDues / cap) * 100} over />}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-3">
            <div>
              <dt className="text-xs text-muted-foreground">Savings target</dt>
              <dd className="tabular font-medium">{formatPeso(savingsTarget(settings))}</dd>
            </div>
            {bills.length > 0 && (
              <div>
                <dt className="text-xs text-muted-foreground">Bills still due</dt>
                <dd className="tabular font-medium">{formatPeso(thisMonthBills)}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-muted-foreground">Left to live on</dt>
              <dd className={`tabular font-medium ${spendable < 0 ? "text-destructive" : ""}`}>{formatPeso(spendable)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Suggested allowance ({payouts}× a month)</dt>
              <dd className="tabular font-medium">{formatPeso(perPayout)}</dd>
            </div>
            {cap > 0 && (
              <div>
                <dt className="text-xs text-muted-foreground">Room to borrow per month</dt>
                <dd className="tabular font-medium">{formatPeso(room)}</dd>
              </div>
            )}
          </dl>
          <p className="text-xs text-muted-foreground">
            Allowances set to <b>Auto</b> on the <Link href="/allowance" className="text-primary underline">Allowance</Link> page get the suggested amount. Bulsa asks before saving a loan that would leave you short{cap > 0 && " or goes over the cap"}.
          </p>
        </Card>
      )}

      <Card>
        <ActionForm action={saveProfile} success="Profile saved" className="grid grid-cols-2 gap-3">
          <Label className="col-span-2">
            Name
            <Input name="display_name" defaultValue={settings.display_name ?? ""} placeholder="Your name" maxLength={60} />
          </Label>
          <Label className="col-span-2">
            Monthly salary / income (₱)
            <Input name="salary" inputMode="decimal" required defaultValue={centavosToInput(salary)} className="tabular" />
            <span className="text-xs font-normal text-muted-foreground">Cap and savings are a share of this. A cap of 0% means no cap.</span>
          </Label>
          <Label>
            Utang cap (%)
            <Input name="utang_cap_percent" type="number" inputMode="numeric" min={0} max={100} required defaultValue={settings.utang_cap_percent} />
          </Label>
          <Label>
            Savings (%)
            <Input name="savings_percent" type="number" inputMode="numeric" min={0} max={100} required defaultValue={settings.savings_percent} />
          </Label>
          <Label className="col-span-2">
            Savings buffer (₱)
            <Input name="buffer" inputMode="decimal" required defaultValue={centavosToInput(settings.savings_buffer_centavos)} className="tabular" />
            <span className="text-xs font-normal text-muted-foreground">Kept out of Safe to spend.</span>
          </Label>
          <SubmitButton className="col-span-2">Save profile</SubmitButton>
        </ActionForm>
      </Card>

      {salary > 0 && (
        <Card className="grid gap-3">
          <div>
            <p className="font-medium">Pay change{settings.pay_change && <span className="text-primary"> · Planned</span>}</p>
            <p className="text-xs text-muted-foreground">
              For new deductions or a raise. Allowances with a fixed amount change by the same share from that month on.
            </p>
          </div>
          {settings.pay_change ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm tabular">
                <b>{formatPeso(settings.pay_change.salary)}</b> a month from {monthLabel(settings.pay_change.from.slice(0, 7))}
              </p>
              <ActionForm action={setPayChange}>
                <input type="hidden" name="remove" value="yes" />
                <SubmitButton variant="outline" pendingText="Removing…">Remove</SubmitButton>
              </ActionForm>
            </div>
          ) : (
            <ActionForm action={setPayChange} className="grid grid-cols-2 gap-3">
              <Label>
                New monthly pay (₱)
                <Input name="new_salary" inputMode="decimal" required placeholder={formatPeso(salary).slice(1)} className="tabular" />
              </Label>
              <Label>
                Starts in
                <select name="from" required defaultValue={months[0]} className={SELECT}>
                  {months.map((m) => (
                    <option key={m} value={m}>{monthLabel(m)}</option>
                  ))}
                </select>
              </Label>
              <SubmitButton className="col-span-2">Save pay change</SubmitButton>
            </ActionForm>
          )}
        </Card>
      )}

      </div>

      <div className="contents lg:grid lg:grid-cols-1 lg:gap-6">
      <Card className="grid gap-3">
        <div>
          <p className="font-medium">Password</p>
          <p className="text-xs text-muted-foreground">Set one to sign in on your phone without an email link.</p>
        </div>
        <PasswordForm email={email} />
      </Card>

      <Card className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">Email reminders{reminders && <span className="text-primary"> · On</span>}</p>
          <p className="text-xs text-muted-foreground">
            Around 9 AM: 3 days before something is due, on the day, the day after, then weekly while it is late.
          </p>
        </div>
        <ActionForm action={setEmailReminders}>
          <input type="hidden" name="on" value={reminders ? "no" : "yes"} />
          <SubmitButton variant="outline">{reminders ? "Turn off" : "Turn on"}</SubmitButton>
        </ActionForm>
      </Card>

      <Card className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">Weekly backup by email{backup && <span className="text-primary"> · On</span>}</p>
          <p className="text-xs text-muted-foreground">
            A copy of everything, sent to your email every 7 days around 9 AM. Anyone who can open that email can read it.
            {mail?.backup_sent_on && ` Last sent ${formatDate(mail.backup_sent_on, true)}.`}
          </p>
        </div>
        <ActionForm action={setEmailBackup}>
          <input type="hidden" name="on" value={backup ? "no" : "yes"} />
          <SubmitButton variant="outline">{backup ? "Turn off" : "Turn on"}</SubmitButton>
        </ActionForm>
      </Card>

      <AppLock />

      <Card>
        <YourData />
      </Card>

      <Card className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium">Appearance</p>
          <p className="text-xs text-muted-foreground">Saved on this device</p>
        </div>
        <ThemeToggle />
      </Card>

      {/* On a computer these are in the sidebar. */}
      <Card className="divide-y divide-border py-1 text-sm lg:hidden">
        <Link href="/payments#available" className="flex min-h-11 items-center justify-between hover:underline">
          <span>Available credit and loans</span>
          <span aria-hidden className="text-muted-foreground">→</span>
        </Link>
        <Link href="/payments#bills" className="flex min-h-11 items-center justify-between hover:underline">
          <span>Bills</span>
          <span aria-hidden className="text-muted-foreground">→</span>
        </Link>
        <Link href="/wallets" className="flex min-h-11 items-center justify-between hover:underline">
          <span>Wallets</span>
          <span aria-hidden className="text-muted-foreground">→</span>
        </Link>
      </Card>

      <form action="/auth/signout" method="post">
        <NeedsInternet>
          <SubmitButton variant="outline" pendingText="Signing out…" className="w-full text-destructive">Sign out</SubmitButton>
        </NeedsInternet>
      </form>

      <DeleteAccount email={email} />
      </div>
    </div>
  );
}
