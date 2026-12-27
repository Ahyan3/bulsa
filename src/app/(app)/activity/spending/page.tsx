import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { LoadedAt } from "@/components/connection";
import { FormDialog, PageActions } from "@/components/modal";
import { MonthPager } from "@/components/month-pager";
import { SpendingMonth } from "@/components/spending-month";
import { SubmitButton } from "@/components/submit-button";
import { Input, Label } from "@/components/ui/input";
import { nextBillDate } from "@/lib/bills";
import { monthLabel } from "@/lib/budget";
import { getCategoryLimits, getSpending } from "@/lib/data";
import { manilaToday, now } from "@/lib/dates";
import { centavosToInput, formatPeso } from "@/lib/money";
import { spendByMonth } from "@/lib/spending";
import { createClient } from "@/lib/supabase/server";
import { EXPENSE_CATEGORIES } from "@/lib/types";
import { setCategoryLimits } from "../../actions";

export const metadata = { title: "Where the money goes" };

export default async function SpendingPage() {
  const supabase = await createClient();
  const today = manilaToday();
  const month = today.slice(0, 7);
  // This month and the 5 before it.
  const [rows, limits] = await Promise.all([getSpending(supabase, nextBillDate(today, 1, -5)), getCategoryLimits(supabase)]);
  const months = spendByMonth(rows, limits, month);
  const hasLimits = Object.keys(limits).length > 0;

  return (
    <div className="relative grid gap-4 lg:gap-6">
      <LoadedAt at={now()} />
      <Link href="/activity" className="flex min-h-9 w-fit items-center text-sm font-medium text-primary hover:underline lg:-mb-4">← Activity</Link>
      <h1 className="text-2xl font-bold tracking-tight">Where the money goes</h1>
      <PageActions>
        <FormDialog label={hasLimits ? "Change limits" : "Set monthly limits"} edits={hasLimits} primary={!hasLimits}>
          <ActionForm action={setCategoryLimits} success="Limits saved" className="grid grid-cols-2 gap-3">
            <p className="col-span-2 text-sm text-muted-foreground">The most you want to spend in a month. Leave it blank for no limit.</p>
            {EXPENSE_CATEGORIES.map((c, n) => (
              <Label key={c.name}>
                <span>
                  <span aria-hidden>{c.emoji}</span> {c.name}
                </span>
                <Input
                  key={String(limits[c.name])}
                  name={`limit-${n}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="No limit"
                  defaultValue={limits[c.name] ? centavosToInput(limits[c.name]) : ""}
                  className="font-normal tabular"
                />
              </Label>
            ))}
            <SubmitButton className="col-span-2">Save limits</SubmitButton>
          </ActionForm>
        </FormDialog>
      </PageActions>
      <MonthPager
        home={month}
        pages={months.map((m, n) => ({
          key: m.month,
          title: monthLabel(m.month),
          total: `${formatPeso(m.total)} spent`,
          content: <SpendingMonth data={m} before={months[n - 1]} current={m.month === month} />,
        }))}
      />
    </div>
  );
}
