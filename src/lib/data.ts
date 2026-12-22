import type { createClient } from "@/lib/supabase/server";
import { must } from "@/lib/errors";
import type { BudgetSettings, Due } from "@/lib/budget";

type Client = Awaited<ReturnType<typeof createClient>>;

export type Settings = BudgetSettings & {
  display_name: string | null;
  savings_buffer_centavos: number;
};

export const DEFAULT_SETTINGS: Settings = {
  display_name: null,
  savings_buffer_centavos: 0,
  monthly_salary_centavos: 0,
  utang_cap_percent: 30,
  savings_percent: 10,
};

export async function getSettings(supabase: Client): Promise<Settings> {
  const saved = must(
    await supabase
      .from("settings")
      .select("display_name,savings_buffer_centavos,monthly_salary_centavos,utang_cap_percent,savings_percent")
      .maybeSingle(),
  );
  return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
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

/** How many allowance payouts land in a month, from all schedules (15 & 30 = 2). */
export function payoutsPerMonth(schedules: { schedule_days: number[] }[]) {
  return schedules.reduce((n, a) => n + a.schedule_days.length, 0);
}
