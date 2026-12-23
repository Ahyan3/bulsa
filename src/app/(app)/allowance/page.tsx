import { ConfirmButton } from "@/components/confirm-button";
import { RelativeDue } from "@/components/due-badge";
import { BrandLogo } from "@/components/brand-logo";
import { WalletPicker } from "@/components/wallet-picker";
import { must } from "@/lib/errors";
import { LoadedAt } from "@/components/connection";
import { createClient } from "@/lib/supabase/server";
import { formatPeso } from "@/lib/money";
import { formatDate, manilaToday, now, nextPayday } from "@/lib/dates";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { FormDialog, PageActions } from "@/components/modal";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import type { Allowance, Wallet } from "@/lib/types";
import { addAllowance, deleteAllowance, receiveAllowance, setAllowanceAuto } from "../actions";
import Link from "next/link";
import { getActiveBills, getSettings, getUpcomingDues, payoutsPerMonth } from "@/lib/data";
import { billsInMonth } from "@/lib/bills";
import { duesByMonth, suggestedAllowance } from "@/lib/budget";

export const metadata = { title: "Allowance" };

export default async function AllowancePage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [allowRes, walletRes, settings, dues, bills] = await Promise.all([
    supabase.from("allowances").select("id,wallet_id,name,amount_centavos,schedule_days,next_date,auto_amount").order("next_date"),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
    getSettings(supabase),
    getUpcomingDues(supabase),
    getActiveBills(supabase),
  ]);
  const allowances = (must(allowRes) ?? []) as (Allowance & { auto_amount: boolean })[];
  const wallets = (must(walletRes) ?? []) as Wallet[];
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));
  const walletById = new Map(wallets.map((w) => [w.id, w]));
  const hasSalary = settings.monthly_salary_centavos > 0;
  const month = today.slice(0, 7);
  const monthDues = (duesByMonth(dues).get(month) ?? 0) + billsInMonth(bills, month);
  const { perPayout } = suggestedAllowance(settings, monthDues, payoutsPerMonth(allowances) || 2);

  return (
    <div className="relative grid gap-4 lg:grid-cols-[repeat(auto-fill,minmax(24rem,1fr))] lg:items-start">
      <LoadedAt at={now()} />
      <header className="lg:col-span-full lg:mb-2 lg:pr-60">
        <h1 className="text-2xl font-bold tracking-tight">Allowance</h1>
        <p className="text-sm text-muted-foreground">Tap Received when it lands. It goes into the wallet and the next date moves forward.</p>
      </header>

      {allowances.map((a) => (
        <Card key={a.id} className="grid gap-3">
          <div className="flex items-start gap-3">
            {walletById.has(a.wallet_id) && (
              <BrandLogo name={walletById.get(a.wallet_id)!.name} cash={walletById.get(a.wallet_id)!.type === "cash"} />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{a.name}</p>
              <p className="text-xs text-muted-foreground">
                Into {walletName.get(a.wallet_id) ?? "a hidden wallet"} · every {a.schedule_days.join(" & ")}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-lg font-semibold tabular">
                {formatPeso(a.auto_amount && hasSalary ? perPayout : a.amount_centavos)}
              </p>
              {a.auto_amount && hasSalary && <Badge tone="success">Auto from salary</Badge>}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className={`text-sm ${a.next_date < today ? "text-destructive" : ""}`}>
              {formatDate(a.next_date)} · <RelativeDue date={a.next_date} today={today} />
            </p>
            <ActionForm action={receiveAllowance} success={`${a.name} added to ${walletName.get(a.wallet_id) ?? "your wallet"}`}>
              <input type="hidden" name="id" value={a.id} />
              <SubmitButton pendingText="Adding…">Received</SubmitButton>
            </ActionForm>
          </div>
          <div className="flex flex-wrap gap-x-6 border-t border-border pt-2">
            {hasSalary && (
              <ActionForm action={setAllowanceAuto} success="Allowance updated">
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="auto" value={a.auto_amount ? "false" : "true"} />
                <button className="min-h-9 text-sm font-medium text-primary hover:underline">
                  {a.auto_amount ? "Use a fixed amount" : `Adjust to salary (${formatPeso(perPayout)})`}
                </button>
              </ActionForm>
            )}
            <ActionForm action={deleteAllowance} success="Schedule removed">
              <input type="hidden" name="id" value={a.id} />
              <ConfirmButton confirm="Tap again to remove">Remove schedule</ConfirmButton>
            </ActionForm>
          </div>
        </Card>
      ))}

      <PageActions>
      <FormDialog label="Add allowance schedule" primary>
        {wallets.length === 0 ? (
          <p className="text-sm text-muted-foreground"><Link href="/wallets" className="text-primary underline">Add a wallet</Link> first, so the allowance has somewhere to go.</p>
        ) : (
          <ActionForm action={addAllowance} resetOnSuccess success="Schedule added" className="grid grid-cols-2 gap-3">
            <Label className="col-span-2">
              Name
              <Input name="name" defaultValue="Allowance" />
            </Label>
            <Label className="col-span-2">
              Amount (₱)
              <Input name="amount" inputMode="decimal" required placeholder="2,500.00" className="tabular" />
            </Label>
            <WalletPicker wallets={wallets} label="Goes into" className="col-span-2" />
            <Label>
              Days of month
              <Input name="days" defaultValue="15, 30" required />
            </Label>
            <Label>
              Next date
              <Input name="next_date" type="date" required defaultValue={nextPayday(today, [15, 30])} />
            </Label>
            <p className="col-span-2 text-xs text-muted-foreground">Day 30 or 31 moves to the last day in short months.</p>
            {hasSalary && (
              <label className="col-span-2 flex items-center gap-2 text-sm">
                <input type="checkbox" name="auto_amount" defaultChecked className="h-5 w-5 shrink-0 accent-[var(--primary)]" />
                Adjust to my salary each payout (now {formatPeso(perPayout)})
              </label>
            )}
            <SubmitButton className="col-span-2">Add schedule</SubmitButton>
          </ActionForm>
        )}
      </FormDialog>
      </PageActions>

      <Card className="text-sm lg:col-span-full">
        {hasSalary ? (
          <p>
            Salary {formatPeso(settings.monthly_salary_centavos)} · utang cap {settings.utang_cap_percent}% · savings {settings.savings_percent}%.{" "}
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
