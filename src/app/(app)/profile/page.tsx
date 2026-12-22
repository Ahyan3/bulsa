import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { centavosToInput, formatPeso } from "@/lib/money";
import { manilaToday } from "@/lib/dates";
import { getSettings, getUpcomingDues, payoutsPerMonth } from "@/lib/data";
import { borrowingRoom, duesByMonth, savingsTarget, suggestedAllowance, utangCap } from "@/lib/budget";
import { Card, CardTitle, Progress } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { PasswordForm } from "@/components/password-form";
import { saveProfile } from "../actions";

export default async function ProfilePage() {
  const supabase = await createClient();
  const today = manilaToday();
  const month = today.slice(0, 7);
  const [{ data: claims }, settings, dues, allowRes] = await Promise.all([
    supabase.auth.getClaims(),
    getSettings(supabase),
    getUpcomingDues(supabase),
    supabase.from("allowances").select("schedule_days"),
  ]);
  const email = (claims?.claims?.email as string | undefined) ?? "";
  const name = settings.display_name || email.split("@")[0] || "You";
  const initials = name.slice(0, 2).toUpperCase();

  const salary = settings.monthly_salary_centavos;
  const cap = utangCap(settings);
  const thisMonthDues = duesByMonth(dues).get(month) ?? 0;
  const payouts = payoutsPerMonth(allowRes.data ?? []) || 2;
  const { spendable, perPayout } = suggestedAllowance(settings, thisMonthDues, payouts);
  const room = borrowingRoom(settings, dues, month);

  return (
    <div className="grid gap-4">
      <header className="flex items-center gap-3">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
          {initials}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight">{name}</h1>
          <p className="truncate text-sm text-muted-foreground">{email}</p>
        </div>
      </header>

      {salary > 0 && (
        <Card className="grid gap-3">
          <CardTitle>This month with your salary cap</CardTitle>
          <div className="grid gap-1">
            <div className="flex justify-between text-sm">
              <span>Utang due in {new Intl.DateTimeFormat("en-PH", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`))}</span>
              <span className={`tabular font-medium ${thisMonthDues > cap ? "text-destructive" : ""}`}>
                {formatPeso(thisMonthDues)} / {formatPeso(cap)}
              </span>
            </div>
            <Progress value={cap > 0 ? (thisMonthDues / cap) * 100 : 100} />
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Savings target</dt>
              <dd className="tabular font-medium">{formatPeso(savingsTarget(settings))}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Left to live on</dt>
              <dd className={`tabular font-medium ${spendable < 0 ? "text-destructive" : ""}`}>{formatPeso(spendable)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Suggested allowance ({payouts}× a month)</dt>
              <dd className="tabular font-medium">{formatPeso(perPayout)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Room to borrow per month</dt>
              <dd className="tabular font-medium">{formatPeso(room)}</dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">
            Allowances set to <b>Auto</b> on the <Link href="/allowance" className="text-primary underline">Allowance</Link> page receive the suggested amount. New utang that goes over the cap needs a confirm.
          </p>
        </Card>
      )}

      <Card>
        <ActionForm action={saveProfile} className="grid grid-cols-2 gap-3">
          <Label className="col-span-2">
            Name
            <Input name="display_name" defaultValue={settings.display_name ?? ""} placeholder="Ahyan" maxLength={60} />
          </Label>
          <Label className="col-span-2">
            Monthly salary / income (₱)
            <Input name="salary" inputMode="decimal" required defaultValue={centavosToInput(salary)} className="tabular" />
            <span className="text-xs font-normal text-muted-foreground">Set to 0 to turn the salary cap off.</span>
          </Label>
          <Label>
            Utang cap (% of salary)
            <Input name="utang_cap_percent" type="number" min={0} max={100} required defaultValue={settings.utang_cap_percent} />
          </Label>
          <Label>
            Savings (% of salary)
            <Input name="savings_percent" type="number" min={0} max={100} required defaultValue={settings.savings_percent} />
          </Label>
          <Label className="col-span-2">
            Savings buffer kept aside from safe-to-spend (₱)
            <Input name="buffer" inputMode="decimal" required defaultValue={centavosToInput(settings.savings_buffer_centavos)} className="tabular" />
          </Label>
          <SubmitButton className="col-span-2">Save profile</SubmitButton>
        </ActionForm>
      </Card>

      <Card className="grid gap-3">
        <div>
          <p className="font-medium">Password</p>
          <p className="text-xs text-muted-foreground">Set one to sign in on your phone without an email link.</p>
        </div>
        <PasswordForm email={email} />
      </Card>

      <Card className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium">Appearance</p>
          <p className="text-xs text-muted-foreground">Saved on this device</p>
        </div>
        <ThemeToggle />
      </Card>

      <Card className="grid gap-2 text-sm">
        <Link href="/utang#available" className="flex justify-between hover:underline">
          <span>Available credit and loans</span>
          <span className="text-muted-foreground">→</span>
        </Link>
        <Link href="/wallets" className="flex justify-between hover:underline">
          <span>Wallets</span>
          <span className="text-muted-foreground">→</span>
        </Link>
      </Card>

      <form action="/auth/signout" method="post">
        <button className="w-full rounded-md border border-border py-2 text-sm text-destructive hover:bg-muted">Sign out</button>
      </form>
    </div>
  );
}
