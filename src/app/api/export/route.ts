import { NextResponse } from "next/server";
import { manilaToday } from "@/lib/dates";
import { EXPORT_TABLES } from "@/lib/export";
import { createClient } from "@/lib/supabase/server";

const PAGE = 1000; // Supabase returns at most this many rows at a time.

/** Everything the signed-in person has saved, as one file to keep. Amounts are in centavos. */
export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const tables: Record<string, unknown[]> = {};
  for (const table of EXPORT_TABLES) {
    const rows: unknown[] = [];
    for (;;) {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .order(table === "settings" ? "user_id" : "id")
        .range(rows.length, rows.length + PAGE - 1);
      // A file with a hole in it is worse than none.
      if (error) {
        console.error("export failed", table, error.code, error.message);
        return new NextResponse("Couldn't get all your data. Go back and try again.", { status: 502 });
      }
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    tables[table] = rows;
  }

  const today = manilaToday();
  return new NextResponse(JSON.stringify({ app: "Bulsa", exported_on: today, amounts: "PHP centavos", tables }, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="bulsa-${today}.json"`,
      "cache-control": "private, no-store",
    },
  });
}
