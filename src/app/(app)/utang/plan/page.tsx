import Link from "next/link";
import { LoadedAt } from "@/components/connection";
import { DebtPlan } from "@/components/debt-plan";
import { Card } from "@/components/ui/card";
import { billDues, nextBillDate } from "@/lib/bills";
import { duesByMonth } from "@/lib/budget";
import { getActiveBills, getSettings } from "@/lib/data";
import { manilaToday, now } from "@/lib/dates";
import { must } from "@/lib/errors";
import { planDebts } from "@/lib/plan";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Debt-free plan" };

export default async function PlanPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const [utangRes, creditRes, settings, bills] = await Promise.all([
    supabase.from("utangs").select("id,title,monthly_bills,lender:lenders(name),installments(amount_centavos,status,due_date)").eq("status", "active"),
    supabase.from("credit_lines").select("id,name,balance_centavos,min_due_centavos,due_day,next_due_date,lender:lenders(name)").eq("archived", false),
    getSettings(supabase),
    getActiveBills(supabase),
  ]);
  const debts = planDebts(
    (must(utangRes) ?? []) as unknown as Parameters<typeof planDebts>[0],
    (must(creditRes) ?? []) as unknown as Parameters<typeof planDebts>[1],
  );
  // Bills can go on for years. Two years ahead is enough to find the heaviest month.
  const billMonths = duesByMonth(
    bills.flatMap((b) => billDues(b, nextBillDate(today, 31, 24)).map((d) => ({ due_date: d.date, amount_centavos: b.amount_centavos }))),
  );

  return (
    <div className="relative grid gap-4 lg:gap-6">
      <LoadedAt at={now()} />
      <Link href="/payments#utang" className="flex min-h-9 w-fit items-center text-sm font-medium text-primary hover:underline lg:-mb-4">← Payments</Link>
      <h1 className="text-2xl font-bold tracking-tight">Debt-free plan</h1>
      {debts.length === 0 ? (
        <Card className="text-sm text-muted-foreground">You have no utang left to pay. Nice.</Card>
      ) : (
        <DebtPlan debts={debts} bills={Object.fromEntries(billMonths)} salary={settings.monthly_salary_centavos} payChange={settings.pay_change} today={today} />
      )}
    </div>
  );
}
