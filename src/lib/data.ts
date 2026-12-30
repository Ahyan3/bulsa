import { ACTIVITY_COLUMNS, type ActivityRow } from "@/lib/activity";
import type { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/errors";
import { utangCap, type BudgetSettings, type Due, type PayChange } from "@/lib/budget";
import type { Outlook } from "@/lib/borrow";
import { manilaToday } from "@/lib/dates";
import type { LenderCredit } from "@/lib/credit";
import { payLaterOptions, type PayLater } from "@/lib/paylater";
import { readLimits, type Limits, type SpendRow } from "@/lib/spending";
import type { Bill } from "@/lib/types";

/** What PaySchedule needs. */
export const PAY_COLUMNS = "amount_centavos,schedule_days,next_date,auto_amount,next_amount_centavos,next_amount_from";

type Client = Awaited<ReturnType<typeof createClient>>;

export type Settings = BudgetSettings & {
  display_name: string | null;
  savings_buffer_centavos: number;
  /** Planned, not started yet. Once it starts, it is the monthly salary. */
  pay_change: PayChange | null;
};

export const DEFAULT_SETTINGS: Settings = {
  display_name: null,
  savings_buffer_centavos: 0,
  monthly_salary_centavos: 0,
  utang_cap_percent: 30,
  savings_percent: 10,
  pay_change: null,
};

export async function getSettings(supabase: Client): Promise<Settings> {
  const saved = must(
    await supabase
      .from("settings")
      .select("display_name,savings_buffer_centavos,monthly_salary_centavos,utang_cap_percent,savings_percent,next_salary_centavos,next_salary_from")
      .maybeSingle(),
  );
  if (!saved) return DEFAULT_SETTINGS;
  const { next_salary_centavos: salary, next_salary_from: from, ...rest } = saved;
  if (salary == null || from == null) return { ...rest, pay_change: null };
  return from <= manilaToday() ? { ...rest, monthly_salary_centavos: salary, pay_change: null } : { ...rest, pay_change: { salary, from } };
}

/** Every unpaid installment plus each credit line's minimum due, as dated amounts. */
export async function getUpcomingDues(supabase: Client): Promise<Due[]> {
  const [inst, credit] = await Promise.all([
    supabase.from("installments").select("due_date,amount_centavos").eq("status", "upcoming"),
    supabase.from("credit_lines").select("next_due_date,min_due_centavos").eq("archived", false).gt("min_due_centavos", 0),
  ]);
  return [
    ...(must(inst) ?? []),
    ...(must(credit) ?? []).map((c) => ({ due_date: c.next_due_date, amount_centavos: c.min_due_centavos })),
  ];
}

/** Bills that still have something to pay, soonest first. */
export async function getActiveBills(supabase: Client): Promise<Bill[]> {
  const bills = must(
    await supabase
      .from("bills")
      .select("id,name,amount_centavos,interval_months,interval_days,due_day,next_due_date,payments_total,payments_made")
      .order("next_due_date"),
  ) as Bill[] | null;
  return (bills ?? []).filter((b) => b.payments_total == null || b.payments_made < b.payments_total);
}

/** How many allowance payouts land in a month, from all schedules (15 & 30 = 2). */
export function payoutsPerMonth(schedules: { schedule_days: number[] }[]) {
  return schedules.reduce((n, a) => n + a.schedule_days.length, 0);
}

/** The money ahead: what is in the wallets, the pay coming in, and everything due. */
export async function getOutlook(supabase: Client): Promise<Outlook> {
  const [wallets, allowances, dues, bills, settings] = await Promise.all([
    supabase.from("wallets").select("balance_centavos").eq("archived", false),
    supabase.from("allowances").select(PAY_COLUMNS),
    getUpcomingDues(supabase),
    getActiveBills(supabase),
    getSettings(supabase),
  ]);
  return {
    balance: (must(wallets) ?? []).reduce((s, w) => s + w.balance_centavos, 0),
    buffer: settings.savings_buffer_centavos,
    salary: settings.monthly_salary_centavos,
    change: settings.pay_change,
    allowances: must(allowances) ?? [],
    dues,
    bills,
  };
}

/** SPayLater and TikTok PayLater as ways to pay, or any one lender, with the credit left and what each month already owes. */
export async function getPayLater(supabase: Client, today: string, lenderId?: string): Promise<PayLater> {
  const [lenders, utangs, lines, outlook, settings] = await Promise.all([
    supabase.from("lenders").select("id,name,kind,credit_limit_centavos"),
    supabase.from("utangs").select("lender_id,installments(amount_centavos,status,due_date)"),
    supabase.from("credit_lines").select("lender_id,limit_centavos,balance_centavos").eq("archived", false),
    getOutlook(supabase),
    getSettings(supabase),
  ]);
  return payLaterOptions({
    lenders: (must(lenders) ?? []) as LenderCredit[],
    utangs: must(utangs) ?? [],
    lines: must(lines) ?? [],
    outlook,
    cap: utangCap(settings),
    today,
    lenderId,
  });
}

const PAGE = 1000; // Supabase returns at most this many rows at a time.

/** Spending and payments from `from` on. Read in pages, because a total with rows missing would be wrong. */
export async function getSpending(supabase: Client, from: string): Promise<SpendRow[]> {
  const rows: SpendRow[] = [];
  for (;;) {
    const page = must(
      await supabase
        .from("transactions")
        .select("id,type,category,spend_as,amount_centavos,occurred_on,note")
        .in("type", ["expense", "payment"])
        .gte("occurred_on", from)
        .order("id")
        .range(rows.length, rows.length + PAGE - 1),
    ) as SpendRow[] | null;
    rows.push(...(page ?? []));
    if ((page?.length ?? 0) < PAGE) return rows;
  }
}

/** Every entry, newest first. A search has to look at all of them. */
export async function getAllActivity(supabase: Client): Promise<ActivityRow[]> {
  const rows: ActivityRow[] = [];
  for (;;) {
    const page = must(
      await supabase
        .from("transactions")
        .select(ACTIVITY_COLUMNS)
        .order("occurred_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(rows.length, rows.length + PAGE - 1),
    ) as unknown as ActivityRow[] | null;
    rows.push(...(page ?? []));
    if ((page?.length ?? 0) < PAGE) return rows;
  }
}

/** Monthly spending limits by category name. */
export async function getCategoryLimits(supabase: Client): Promise<Limits> {
  return readLimits(must(await supabase.from("settings").select("category_limits").maybeSingle())?.category_limits);
}
