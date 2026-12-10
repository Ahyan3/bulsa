import { createClient } from "@/lib/supabase/server";
import { formatPeso } from "@/lib/money";
import { formatDate, manilaToday } from "@/lib/dates";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Collapsible } from "@/components/collapsible";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/submit-button";
import type { Allowance, Wallet } from "@/lib/types";
import { addAllowance, deleteAllowance, receiveAllowance, setAllowanceAuto } from "../actions";
import Link from "next/link";
import { getSettings, getUpcomingDues, payoutsPerMonth } from "@/lib/data";
import { duesByMonth, suggestedAllowance } from "@/lib/budget";
import { Badge } from "@/components/ui/card";

export default async function AllowancePage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [allowRes, walletRes, settings, dues] = await Promise.all([
    supabase.from("allowances").select("id,wallet_id,name,amount_centavos,schedule_days,next_date,auto_amount").order("next_date"),
    supabase.from("wallets").select("id,name,type,balance_centavos,archived").eq("archived", false).order("created_at"),
    getSettings(supabase),
    getUpcomingDues(supabase),
  ]);
  const allowances = (allowRes.data ?? []) as (Allowance & { auto_amount: boolean })[];
  const wallets = (walletRes.data ?? []) as Wallet[];
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));
  const hasSalary = settings.monthly_salary_centavos > 0;
  const monthDues = duesByMonth(dues).get(today.slice(0, 7)) ?? 0;
  const { perPayout } = suggestedAllowance(settings, monthDues, payoutsPerMonth(allowances) || 2);

  return (
    <div className="grid gap-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Allowance</h1>
        <p className="text-sm text-muted-foreground">Tap Received when it lands; the wallet goes up and the next date moves forward.</p>
      </header>

      {allowances.map((a) => (
        <Card key={a.id} className="grid gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-medium">{a.name}</p>
              <p className="text-xs text-muted-foreground">
                Into {walletName.get(a.wallet_id) ?? "a hidden wallet"} · every {a.schedule_days.join(" & ")} of the month
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-semibold tabular">
                {formatPeso(a.auto_amount && hasSalary ? perPayout : a.amount_centavos)}
              </p>
              {a.auto_amount && hasSalary && <Badge tone="success">Auto from salary</Badge>}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className={`text-sm ${a.next_date < today ? "text-destructive" : ""}`}>
              Next: {formatDate(a.next_date, true)}
            </p>
            <ActionForm action={receiveAllowance}>
              <input type="hidden" name="id" value={a.id} />
              <SubmitButton size="sm" pendingText="Adding…">Received</SubmitButton>
            </ActionForm>
          </div>
          <div className="flex gap-4">
            {hasSalary && (
              <ActionForm action={setAllowanceAuto}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="auto" value={a.auto_amount ? "false" : "true"} />
                <button className="text-xs text-primary hover:underline">
                  {a.auto_amount ? "Use a fixed amount" : `Auto-adjust to salary (${formatPeso(perPayout)})`}
                </button>
              </ActionForm>
            )}
            <ActionForm action={deleteAllowance}>
              <input type="hidden" name="id" value={a.id} />
              <button className="text-xs text-muted-foreground hover:underline">Remove schedule</button>
            </ActionForm>
          </div>
        </Card>
      ))}

      <Collapsible summary="Add allowance schedule" open={allowances.length === 0}>
        {wallets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add a wallet first.</p>
        ) : (
          <ActionForm action={addAllowance} resetOnSuccess className="grid grid-cols-2 gap-3">
            <Label className="col-span-2">
              Name
              <Input name="name" defaultValue="Allowance" />
            </Label>
            <Label>
              Amount (₱)
              <Input name="amount" inputMode="decimal" required placeholder="2,500.00" className="tabular" />
            </Label>
            <Label>
              Goes into
              <Select name="wallet_id" defaultValue={wallets[0].id}>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </Select>
            </Label>
            <Label>
              Days of month
              <Input name="days" defaultValue="15, 30" required />
            </Label>
            <Label>
              Next date
              <Input name="next_date" type="date" required />
            </Label>
            <p className="col-span-2 text-xs text-muted-foreground">Day 30 or 31 moves to the last day in short months.</p>
            {hasSalary && (
              <label className="col-span-2 flex items-center gap-2 text-sm">
                <input type="checkbox" name="auto_amount" defaultChecked className="h-4 w-4 accent-[var(--primary)]" />
                Auto-adjust to my salary cap (now {formatPeso(perPayout)} per payout)
              </label>
            )}
            <SubmitButton className="col-span-2">Add schedule</SubmitButton>
          </ActionForm>
        )}
      </Collapsible>

      <Card className="text-sm">
        {hasSalary ? (
          <p>
            Salary {formatPeso(settings.monthly_salary_centavos)} · utang cap {settings.utang_cap_percent}% · savings {settings.savings_percent}%.{" "}
            <Link href="/profile" className="text-primary underline">Change in Profile</Link>
          </p>
        ) : (
          <p>
            Set your monthly salary in <Link href="/profile" className="text-primary underline">Profile</Link> and allowance can adjust to it automatically.
          </p>
        )}
      </Card>
    </div>
  );
}
