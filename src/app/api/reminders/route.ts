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
  // Nobody is signed in here. The database checks the key too.
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  // Home shows a warning when this isn't null, or when nothing was noted at all.
  const note = async (problem: "password" | "mail" | null) => {
    const { error } = await supabase.rpc("note_email_check", { p_key: key, p_problem: problem });
    if (error) console.error("note_email_check failed", error.code, error.message);
  };
  if (!pass && !smtp) {
    await note("password");
    return fail("GMAIL_APP_PASSWORD is missing in Vercel");
  }
  const today = manilaToday();
  const mailer = createTransport(smtp ?? { host: "smtp.gmail.com", port: 465, secure: true, auth: { user: FROM, pass: pass! }, connectionTimeout: 15_000, socketTimeout: 30_000 });
  // Signs in to Gmail even on a day with nothing to send, so a password that stopped working shows up that day.
  let problem: "password" | "mail" | null = null;
  try {
    await mailer.verify();
  } catch (e) {
    const code = (e as { code?: string }).code;
    problem = code === "EAUTH" ? "password" : "mail";
    console.error("Gmail sign-in failed", code, (e as { responseCode?: number }).responseCode);
  }
  // One can't stop the other.
  const reminders = await sendReminders(supabase, mailer, key, today);
  const backups = await sendBackups(supabase, mailer, key, today);
  mailer.close();
  // When the sign-in failed but every email still went out, it was only a moment.
  if (problem && !reminders.failed && !backups.failed && reminders.sent + backups.sent) problem = null;
  // A check that couldn't read its lists isn't one that worked: Home says so once a day has gone by without a good one.
  if (problem || !(reminders.broken || backups.broken)) await note(problem);
  console.log(`reminders: ${reminders.sent} sent, ${reminders.failed} failed; backups: ${backups.sent} sent, ${backups.failed} failed`);
  return NextResponse.json({ reminders, backups, problem }, { status: problem || reminders.failed + backups.failed ? 500 : 200 });
}

type Mail = Email & { attachments?: { filename: string; content: string; contentType: string }[] };
type Transporter = ReturnType<typeof createTransport>;
/** `broken`: the list couldn't be read, so nobody was checked. */
type Count = { sent: number; failed: number; broken?: boolean };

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

/** Whether it went out, so Home can say when it didn't. */
async function noteEmail(supabase: SupabaseClient, key: string, userId: string, kind: "reminder" | "backup", sent: boolean) {
  const { error } = await supabase.rpc("note_email", { p_key: key, p_user_id: userId, p_kind: kind, p_sent: sent });
  if (error) console.error("note_email failed", error.code, error.message);
}

async function sendReminders(supabase: SupabaseClient, mailer: Transporter, key: string, today: string): Promise<Count> {
  const count = { sent: 0, failed: 0 };
  const { data, error } = await supabase.rpc("due_reminders", { p_key: key });
  if (error) {
    console.error("due_reminders failed", error.code, error.message);
    return { sent: 0, failed: 1, broken: true };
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
    const sent = await send(mailer, who.email, mail, "reminder");
    await noteEmail(supabase, key, who.user_id, "reminder", sent);
    if (sent) count.sent++;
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
    return { sent: 0, failed: 1, broken: true };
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
    const sent = mail !== null && (await send(mailer, who.email, mail, "backup"));
    await noteEmail(supabase, key, who.user_id, "backup", sent);
    if (sent) count.sent++;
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
