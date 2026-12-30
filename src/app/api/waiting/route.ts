import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { dbErrorText } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { isWaiting } from "@/lib/waiting";

/**
 * Saves one entry that was typed without internet (src/components/waiting-entries.tsx).
 * 200: saved, now or by an earlier try. 422: refused, so trying again as it is won't help. Anything else: try again later.
 */
export async function POST(request: NextRequest) {
  const entry: unknown = await request.json().catch(() => null);
  if (!isWaiting(entry)) return NextResponse.json({ error: "This entry can't be read. Delete it and type it again." }, { status: 422 });

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  // Never into someone else's account, when the phone was handed over or another person signed in.
  if (data?.claims?.sub !== entry.account) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { error } = await supabase.rpc("record_cash", {
    p_wallet_id: entry.wallet_id,
    p_type: entry.type,
    p_amount: entry.amount,
    p_category: entry.category,
    p_note: entry.note,
    p_on: entry.on,
    p_request_id: entry.id,
  });
  if (error) {
    const code = error.code ?? "";
    console.error("waiting entry not saved", code, error.message);
    // Raised by Bulsa's own function (P0001) or a value it can't hold (22, 23): the same answer every time.
    const refused = /^(?:P0001|2[23]\w{3})$/.test(code);
    const text = error.message === "wallet not found" ? "This wallet was deleted." : dbErrorText(error);
    return NextResponse.json({ error: text }, { status: refused ? 422 : 503 });
  }
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}
