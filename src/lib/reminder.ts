import { billDues } from "./bills.ts";
import { daysBetween, formatDate, relativeDue } from "./dates.ts";
import { formatPeso } from "./money.ts";
import type { Bill } from "./types.ts";

export type ReminderDue = { date: string; centavos: number; name: string };
/** One person in what `due_reminders` returns. */
export type ReminderFor = { user_id: string; email: string; first: boolean; dues: ReminderDue[]; bills: Bill[] };
export type Email = { subject: string; text: string; html: string };

const AHEAD = 3; // Days. The same reach as the Android app and `due_reminders`.
const SITE = "https://bulsa-six.vercel.app";

/** Days that are worth an email: 3 days before, the day itself, the day after, then once a week while it is late. */
const worthIt = (days: number) => days === AHEAD || days === 0 || days === -1 || (days < 0 && days % 7 === 0);

const sum = (dues: ReminderDue[]) => dues.reduce((s, d) => s + d.centavos, 0);
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Today's email, or null when there is nothing new to say. The first one ever goes out for anything that is close. */
export function reminderEmail(who: Pick<ReminderFor, "first" | "dues" | "bills">, today: string): Email | null {
  const until = new Date(Date.parse(`${today}T00:00:00Z`) + AHEAD * 86_400_000).toISOString().slice(0, 10);
  const dues = [...who.dues, ...who.bills.flatMap((b) => billDues(b, until, today).map((d) => ({ date: d.date, centavos: b.amount_centavos, name: b.name })))]
    .filter((d) => d.date <= until)
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  if (!dues.length || !(who.first || dues.some((d) => worthIt(daysBetween(today, d.date))))) return null;

  const late = dues.filter((d) => d.date < today);
  const now = dues.filter((d) => d.date === today);
  const soon = dues.filter((d) => d.date > today);
  const parts = [now.length && `${formatPeso(sum(now))} due today`, late.length && `${formatPeso(sum(late))} late`, soon.length && `${formatPeso(sum(soon))} due soon`].filter(Boolean) as string[];
  const subject = parts.slice(0, 2).join(", ");
  const groups = ([["Late", late], ["Due today", now], ["Coming up", soon]] as const).filter(([, g]) => g.length);
  const foot = "You get this because email reminders are on in Bulsa. Turn them off in Profile";

  const text = [
    ...groups.map(([title, g]) => [title, ...g.map((d) => `- ${d.name}: ${formatPeso(d.centavos)}, ${formatDate(d.date)} (${relativeDue(d.date, today)})`)].join("\n")),
    `Total: ${formatPeso(sum(dues))}`,
    `Open Bulsa: ${SITE}`,
    `Already paid one? Mark it paid in Bulsa and it leaves the next email.`,
    `${foot}: ${SITE}/profile`,
  ].join("\n\n");
  return { subject, text, html: html(subject, groups, sum(dues), today, foot) };
}

function html(subject: string, groups: (readonly [string, ReminderDue[]])[], total: number, today: string, foot: string): string {
  const row = (d: ReminderDue, isLate: boolean) => `<tr>
      <td class="ink line" style="padding:12px 12px 12px 0;border-top:1px solid #e4e2df;font-size:16px;line-height:22px;color:#1c1917;word-break:break-word;">${escape(d.name)}<br><span class="${isLate ? "late" : "soft"}" style="font-size:14px;line-height:20px;color:${isLate ? "#b91c1c" : "#6b6560"};">${formatDate(d.date)} · ${relativeDue(d.date, today)}</span></td>
      <td class="ink line" align="right" valign="top" style="padding:12px 0;border-top:1px solid #e4e2df;font-size:16px;line-height:22px;font-weight:bold;color:#1c1917;white-space:nowrap;">${formatPeso(d.centavos)}</td>
    </tr>`;
  const list = groups.map(([title, g]) => `<tr><td class="soft" colspan="2" style="padding:16px 0 8px;font-size:14px;line-height:20px;font-weight:bold;color:#6b6560;">${title}</td></tr>${g.map((d) => row(d, title === "Late")).join("")}`).join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escape(subject)}</title>
<style>
  @media (prefers-color-scheme: dark) {
    .page { background-color: #0c0a09 !important; }
    .card { background-color: #1c1917 !important; border-color: #3a3532 !important; }
    .ink { color: #f5f5f4 !important; }
    .soft { color: #a8a29e !important; }
    .late { color: #f87171 !important; }
    .link { color: #2dd4bf !important; }
    .line { border-color: #3a3532 !important; }
  }
</style>
</head>
<body class="page" style="margin:0;padding:0;background-color:#fafaf9;">
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#fafaf9" style="background-color:#fafaf9;">
<tr><td align="center" style="padding:24px 16px 32px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;font-family:Geist,Roboto,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;">
  <tr><td style="padding:0 4px 16px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="padding-right:10px;"><img src="${SITE}/icon-192.png" width="36" height="36" alt="" style="display:block;border:0;width:36px;height:36px;"></td>
      <td class="ink" style="font-size:22px;line-height:36px;font-weight:bold;color:#1c1917;">bulsa</td>
    </tr></table>
  </td></tr>
  <tr><td class="card" bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e4e2df;border-radius:16px;padding:28px 24px;">
    <h1 class="ink" style="margin:0;font-size:24px;line-height:30px;font-weight:bold;color:#1c1917;">${escape(subject)}</h1>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${list}
    <tr>
      <td class="ink line" style="padding:12px 0 24px;border-top:1px solid #e4e2df;font-size:16px;line-height:22px;font-weight:bold;color:#1c1917;">Total</td>
      <td class="ink line" align="right" style="padding:12px 0 24px;border-top:1px solid #e4e2df;font-size:16px;line-height:22px;font-weight:bold;color:#1c1917;white-space:nowrap;">${formatPeso(total)}</td>
    </tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td align="center" bgcolor="#0f766e" style="background-color:#0f766e;border-radius:10px;"><a href="${SITE}" style="display:block;padding:15px 20px;font-size:16px;line-height:20px;font-weight:bold;color:#ffffff;text-decoration:none;">Open Bulsa</a></td>
    </tr></table>
    <p class="soft" style="margin:20px 0 0;font-size:14px;line-height:21px;color:#6b6560;">Already paid one? Mark it paid in Bulsa and it leaves the next email.</p>
  </td></tr>
  <tr><td class="soft" style="padding:16px 4px 0;font-size:13px;line-height:19px;color:#6b6560;">${foot.replace("Profile", `<a class="link" href="${SITE}/profile" style="color:#0f766e;text-decoration:underline;">Profile</a>`)}.</td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
