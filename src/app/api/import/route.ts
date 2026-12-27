import { gunzipSync } from "node:zlib";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { dbErrorText } from "@/lib/errors";
import { readBackup, rowsFor } from "@/lib/export";
import { createClient } from "@/lib/supabase/server";

const MAX_BYTES = 50_000_000;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Replaces everything the signed-in person has with a backup. `id`: the same one on a retry, so it can't run twice. */
export async function POST(request: NextRequest) {
  const no = (error: string, status: number) => NextResponse.json({ error }, { status });
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return no("You've been signed out. Sign in again.", 401);
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return no("Something went wrong. Refresh the page and try again.", 400);

  let text: string;
  try {
    // Sent zipped, because Vercel takes at most 4.5 MB.
    text = gunzipSync(Buffer.from(await request.arrayBuffer()), { maxOutputLength: MAX_BYTES }).toString("utf8");
  } catch {
    return no("Couldn't read that file. Try again.", 400);
  }
  const read = readBackup(text);
  if ("error" in read) return no(read.error, 400);

  const { error } = await supabase.rpc("import_data", { p_request_id: id, p_tables: rowsFor(read.backup, userId) });
  if (error) {
    console.error("import failed", error.code, error.message);
    // Our own messages, an unreachable server and a missing setup script say what is wrong. The rest means bad values in the file.
    const badValues = /^2[23]/.test(error.code ?? "");
    return no(`${badValues ? "This backup has something Bulsa can't use." : dbErrorText(error)} Nothing was changed.`, 400);
  }
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}
