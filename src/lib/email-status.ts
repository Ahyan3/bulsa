import { addDays, formatDate } from "./dates.ts";

// If Bulsa's emails still work, from what the daily check left in the database (email_status).

export type EmailStatus = {
  reminders: boolean;
  backup: boolean;
  /** The last day the check ran and could sign in to Gmail. */
  ok_on: string | null;
  /** Why the last one couldn't. */
  problem: "password" | "mail" | null;
  /** The day an email to this person couldn't be sent. Empty again once one goes through. */
  reminder_failed: string | null;
  backup_failed: string | null;
};

/** What to show on Home, or null when all is well or no emails are on. */
export function emailProblem(s: EmailStatus | null, today: string): { title: string; text: string } | null {
  if (!s || (!s.reminders && !s.backup)) return null;
  const what = s.reminders && s.backup ? "reminders and backups" : s.reminders ? "reminders" : "backups";
  const since = s.ok_on ? ` The last time it worked was ${formatDate(s.ok_on)}.` : "";
  const until = s.reminders ? " Until then, look here for what is due." : " Until then, use Download my data in Profile.";
  if (s.problem === "password")
    return { title: `Email ${what} stopped`, text: `Gmail no longer accepts Bulsa's app password.${since} Make a new one in the bulsasupport Gmail account, then save it in Vercel as GMAIL_APP_PASSWORD and redeploy.${until}` };
  if (s.problem === "mail") return { title: `Email ${what} aren't going out`, text: `Bulsa couldn't reach Gmail.${since} It tries again tomorrow around 9 AM.${until}` };
  // It runs every day at 9 AM, so yesterday's is the newest there can be before that.
  if (s.ok_on && s.ok_on < addDays(today, -1)) return { title: `Email ${what} stopped`, text: `The daily check didn't run or didn't finish.${since} Look at Schedules and Logs in the Vercel project.${until}` };
  if (s.backup && s.backup_failed) return { title: "Your weekly backup wasn't sent", text: `It failed on ${formatDate(s.backup_failed)}. Bulsa tries again every day around 9 AM. You can also use Download my data in Profile.` };
  if (s.reminders && s.reminder_failed && s.reminder_failed >= addDays(today, -2)) return { title: "A reminder email wasn't sent", text: `It failed on ${formatDate(s.reminder_failed)}. Look at Pay next for what is due.` };
  return null;
}
