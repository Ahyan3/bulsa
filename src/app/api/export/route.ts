import { NextResponse } from "next/server";
import { manilaToday } from "@/lib/dates";
import { readAll } from "@/lib/read-all";
import { createClient } from "@/lib/supabase/server";

/** Everything the signed-in person has saved, as one file to keep. Amounts are in centavos. */
export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const tables = await readAll(supabase);
  if (!tables) return new NextResponse("Couldn't get all your data. Go back and try again.", { status: 502 });

  const today = manilaToday();
  const file = new Blob([JSON.stringify({ app: "Bulsa", exported_on: today, amounts: "PHP centavos", tables }, null, 2)]);
  // As a stream: Vercel cuts off other answers at 4.5 MB, a few thousand entries.
  return new NextResponse(file.stream(), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="bulsa-${today}.json"`,
      "cache-control": "private, no-store",
    },
  });
}
