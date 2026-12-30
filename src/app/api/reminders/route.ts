import { createHash, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createTransport } from "nodemailer";
import { backupEmail, type BackupFor } from "@/lib/backup";
import { manilaToday } from "@/lib/dates";
import type { Email } from "@/lib/email";
import { reminderEmail, type ReminderFor } from "@/lib/reminder";

const FROM = "bulsasupport@gmail.com";
export const maxDuration = 300;

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/**
 * Vercel opens this once a day at 9 AM Manila time (vercel.json) and shows CRON_SECRET. Safe to run again: one reminder a day and one
 * backup a week each.
 */
export async function GET(request: NextRequest) {
  const key = process.env.CRON_SECRET;
  if (!key || !same(request.headers.get("authorization") ?? "", `Bearer ${key}`)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  // Google shows app passwords with spaces in them.
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const smtp = process.env.BULSA_SMTP_URL; // Only for tests.
  if (!pass && !smtp) return fail("GMAIL_APP_PASSWORD is missing in Vercel");

  // Nobody is signed in here. The database checks the key too.
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const today = manilaToday();
  const mailer = createTransport(smtp ?? { host: "smtp.gmail.com", port: 465, secure: true, auth: { user: FROM, pass: pass! }, connectionTimeout: 15_000, socketTimeout: 30_000 });
  // One can't stop the other.
  const reminders = await sendReminders(supabase, mailer, key, today);
  const backups = await sendBackups(supabase, mailer, key, today);
  mailer.close();
  console.log(`reminders: ${reminders.sent} sent, ${reminders.failed} failed; backups: ${backups.sent} sent, ${backups.failed} failed`);
  return NextResponse.json({ reminders, backups }, { status: reminders.failed + backups.failed ? 500 : 200 });
}

type Mail = Email & { attachments?: { filename: string; content: string; contentType: string }[] };
type Transporter = ReturnType<typeof createTransport>;
type Count = { sent: number; failed: number };

async function send(mailer: Transporter, to: string, mail: Mail, what: string): Promise<boolean> {
  try {
    await mailer.sendMail({ from: `Bulsa <${FROM}>`, to, ...mail });
    return true;
  } catch (e) {
    // Only the code: the full error can hold the address.
    console.error(`${what} not sent`, (e as { code?: string }).code, (e as { responseCode?: number }).responseCode);
    return false;
  }
}

async function sendReminders(supabase: SupabaseClient, mailer: Transporter, key: string, today: string): Promise<Count> {
  const count = { sent: 0, failed: 0 };
  const { data, error } = await supabase.rpc("due_reminders", { p_key: key });
  if (error) {
    console.error("due_reminders failed", error.code, error.message);
    return { sent: 0, failed: 1 };
  }
  for (const who of (data ?? []) as ReminderFor[]) {
    const mail = reminderEmail(who, today);
    if (!mail) continue;
    const mine = await supabase.rpc("take_reminder", { p_key: key, p_user_id: who.user_id });
    if (mine.error) {
      count.failed++;
      console.error("take_reminder failed", mine.error.code, mine.error.message);
    }
    if (!mine.data) continue;
    if (await send(mailer, who.email, mail, "reminder")) count.sent++;
    else {
      count.failed++;
      await supabase.rpc("return_reminder", { p_key: key, p_user_id: who.user_id });
    }
  }
  return count;
}

async function sendBackups(supabase: SupabaseClient, mailer: Transporter, key: string, today: string): Promise<Count> {
  const count = { sent: 0, failed: 0 };
  const { data, error } = await supabase.rpc("due_backups", { p_key: key });
  if (error) {
    console.error("due_backups failed", error.code, error.message);
    return { sent: 0, failed: 1 };
  }
  for (const who of (data ?? []) as BackupFor[]) {
    const mine = await supabase.rpc("take_backup", { p_key: key, p_user_id: who.user_id });
    if (mine.error) {
      count.failed++;
      console.error("take_backup failed", mine.error.code, mine.error.message);
    }
    if (!mine.data) continue;
    let mail: Mail | null = null;
    try {
      mail = backupEmail(mine.data, today);
    } catch (e) {
      console.error("backup not usable", (e as Error).message);
    }
    if (mail && (await send(mailer, who.email, mail, "backup"))) count.sent++;
    else {
      count.failed++;
      await supabase.rpc("return_backup", { p_key: key, p_user_id: who.user_id, p_before: who.before });
    }
  }
  return count;
}

function fail(why: string) {
  console.error("reminders failed", why);
  return NextResponse.json({ error: "Reminders aren't set up" }, { status: 503 });
}
