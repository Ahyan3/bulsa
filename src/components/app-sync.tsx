import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { addDays, manilaToday } from "@/lib/dates";
import { billDues } from "@/lib/bills";
import type { Bill } from "@/lib/types";
import { AppBridge, type AppDue } from "@/components/app-bridge";

type Row = {
  due_date: string;
  amount_centavos: number;
  utang: { title: string; lender: { name: string } | null } | null;
};

/** Inside the Android app only: hands unpaid dues to the phone so it can remind you offline. */
export async function AppSync() {
  const inApp = (await headers()).get("user-agent")?.includes("BulsaApp/") || (await cookies()).has("bulsa_app");
  if (!inApp) return null;

  const supabase = await createClient();
  const [inst, credit, bills] = await Promise.all([
    supabase
      .from("installments")
      .select("due_date,amount_centavos,utang:utangs(title,lender:lenders(name))")
      .eq("status", "upcoming")
      .order("due_date")
      .limit(200),
    supabase
      .from("credit_lines")
      .select("name,next_due_date,min_due_centavos")
      .eq("archived", false)
      .gt("min_due_centavos", 0),
    supabase.from("bills").select("id,name,amount_centavos,interval_months,interval_days,due_day,next_due_date,payments_total,payments_made"),
  ]);
  // Enough ahead to keep reminding for a while when the app isn't opened.
  const until = addDays(manilaToday(), 60);
  // Keep the phone's last good list if a query fails.
  if (inst.error || credit.error || bills.error) return null;

  const dues: AppDue[] = [
    ...((inst.data ?? []) as unknown as Row[]).map((i) => ({
      date: i.due_date,
      centavos: i.amount_centavos,
      name: i.utang?.lender?.name ?? i.utang?.title ?? "Utang",
    })),
    ...(credit.data ?? []).map((c) => ({ date: c.next_due_date, centavos: c.min_due_centavos, name: c.name })),
    // The date after next of a bill by the day moves with the day it is paid, which opens the app and sends a new list.
    ...((bills.data ?? []) as Bill[]).flatMap((b) =>
      billDues(b, until).slice(0, b.interval_days ? 1 : undefined).map((d) => ({ date: d.date, centavos: b.amount_centavos, name: b.name })),
    ),
  ];
  return <AppBridge dues={dues} />;
}
