import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createTransport } from "nodemailer";
import { manilaToday } from "@/lib/dates";
import { reminderEmail, type ReminderFor } from "@/lib/reminder";

const FROM = "bulsasupport@gmail.com";
export const maxDuration = 300;

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** Vercel opens this once a day at 9 AM Manila time (vercel.json) and shows CRON_SECRET. Safe to run again: one email a day each. */
export async function GET(request: NextRequest) {
  const key = process.env.CRON_SECRET;
  if (!key || !same(request.headers.get("authorization") ?? "", `Bearer ${key}`)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  // Google shows app passwords with spaces in them.
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const smtp = process.env.BULSA_SMTP_URL; // Only for tests.
  if (!pass && !smtp) return fail("GMAIL_APP_PASSWORD is missing in Vercel");

  // Nobody is signed in here. The database checks the key too.
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc("due_reminders", { p_key: key });
  if (error) return fail(`due_reminders: ${error.code} ${error.message}`);

  const today = manilaToday();
  const mailer = createTransport(smtp ?? { host: "smtp.gmail.com", port: 465, secure: true, auth: { user: FROM, pass: pass! }, connectionTimeout: 15_000, socketTimeout: 30_000 });
  let sent = 0;
  let failed = 0;
  for (const who of (data ?? []) as ReminderFor[]) {
    const mail = reminderEmail(who, today);
    if (!mail) continue;
    const mine = await supabase.rpc("take_reminder", { p_key: key, p_user_id: who.user_id });
    if (mine.error) {
      failed++;
      console.error("take_reminder failed", mine.error.code, mine.error.message);
    }
    if (!mine.data) continue;
    try {
      await mailer.sendMail({ from: `Bulsa <${FROM}>`, to: who.email, ...mail });
      sent++;
    } catch (e) {
      failed++;
      // Only the code: the full error can hold the address.
      console.error("reminder not sent", (e as { code?: string }).code, (e as { responseCode?: number }).responseCode);
      await supabase.rpc("return_reminder", { p_key: key, p_user_id: who.user_id });
    }
  }
  mailer.close();
  console.log(`reminders: ${sent} sent, ${failed} failed`);
  return NextResponse.json({ sent, failed }, { status: failed ? 500 : 200 });
}

function fail(why: string) {
  console.error("reminders failed", why);
  return NextResponse.json({ error: "Reminders aren't set up" }, { status: 503 });
}
