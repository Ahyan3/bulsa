import type { createClient } from "@/lib/supabase/server";
import { EXPORT_TABLES, type Tables } from "@/lib/export";

const PAGE = 1000; // Supabase returns at most this many rows at a time.

/** Every row the signed-in person has, or null when any of it couldn't be read: a copy with a hole in it is worse than none. */
export async function readAll(supabase: Awaited<ReturnType<typeof createClient>>): Promise<Tables | null> {
  const tables: Partial<Tables> = {};
  for (const table of EXPORT_TABLES) {
    const rows: Record<string, unknown>[] = [];
    for (;;) {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .order(table === "settings" ? "user_id" : "id")
        .range(rows.length, rows.length + PAGE - 1);
      if (error) {
        console.error("export failed", table, error.code, error.message);
        return null;
      }
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    tables[table] = rows;
  }
  return tables as Tables;
}
