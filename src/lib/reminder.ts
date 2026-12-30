import { billDues } from "./bills.ts";
import { daysBetween, formatDate, relativeDue } from "./dates.ts";
import { emailPage, escape, SITE, type Email } from "./email.ts";
import { formatPeso } from "./money.ts";
import type { Bill } from "./types.ts";

export type ReminderDue = { date: string; centavos: number; name: string };
/** One person in what `due_reminders` returns. */
export type ReminderFor = { user_id: string; email: string; first: boolean; dues: ReminderDue[]; bills: Bill[] };

const AHEAD = 3; // Days. The same reach as the Android app and `due_reminders`.

/** Days that are worth an email: 3 days before, the day itself, the day after, then once a week while it is late. */
const worthIt = (days: number) => days === AHEAD || days === 0 || days === -1 || (days < 0 && days % 7 === 0);

const sum = (dues: ReminderDue[]) => dues.reduce((s, d) => s + d.centavos, 0);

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
  const body = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${list}
    <tr>
      <td class="ink line" style="padding:12px 0 24px;border-top:1px solid #e4e2df;font-size:16px;line-height:22px;font-weight:bold;color:#1c1917;">Total</td>
      <td class="ink line" align="right" style="padding:12px 0 24px;border-top:1px solid #e4e2df;font-size:16px;line-height:22px;font-weight:bold;color:#1c1917;white-space:nowrap;">${formatPeso(total)}</td>
    </tr></table>`;
  return emailPage({ subject, body, note: "Already paid one? Mark it paid in Bulsa and it leaves the next email.", foot });
}
