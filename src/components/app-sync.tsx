import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { AppBridge, type AppDue } from "@/components/app-bridge";

type Row = {
  due_date: string;
  amount_centavos: number;
  utang: { title: string; lender: { name: string } | null } | null;
};

/** Inside the Android app only: hands unpaid dues to the phone so it can remind you offline. */
export async function AppSync() {
  if (!(await headers()).get("user-agent")?.includes("BulsaApp/")) return null;

  const supabase = await createClient();
  const [inst, credit] = await Promise.all([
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
  ]);
  // Keep the phone's last good list if a query fails.
  if (inst.error || credit.error) return null;

  const dues: AppDue[] = [
    ...((inst.data ?? []) as unknown as Row[]).map((i) => ({
      date: i.due_date,
      centavos: i.amount_centavos,
      name: i.utang?.lender?.name ?? i.utang?.title ?? "Utang",
    })),
    ...(credit.data ?? []).map((c) => ({ date: c.next_due_date, centavos: c.min_due_centavos, name: c.name })),
  ];
  return <AppBridge dues={dues} />;
}
