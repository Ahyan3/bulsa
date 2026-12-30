import { formatDate } from "./dates.ts";
import { emailPage, SITE, type Email } from "./email.ts";
import { backupFile, latestText, readBackup, summarize } from "./export.ts";
import { formatPeso } from "./money.ts";

/** One person in what `due_backups` returns. */
export type BackupFor = { user_id: string; email: string; before: string | null };
export type BackupEmail = Email & { attachments: { filename: string; content: string; contentType: string }[] };

/** The weekly email with everything in one file. Throws when the file couldn't be imported again: that is no backup. */
export function backupEmail(tables: unknown, today: string): BackupEmail {
  const content = backupFile(tables, today);
  const read = readBackup(content);
  if ("error" in read) throw new Error(read.error);
  const s = summarize(read.backup.tables);
  const filename = `bulsa-${today}.json`;
  const subject = `Your Bulsa backup, ${formatDate(today, true)}`;
  const rows = [
    ["In wallets", formatPeso(s.balance)],
    ["Wallets", String(s.wallets)],
    ["Utang", String(s.utangs)],
    ["Bills and credit lines", String(s.bills)],
    ["Activity entries", s.transactions.toLocaleString("en-US")],
    ["Latest activity", latestText(s)],
  ];
  const what = `Everything in your Bulsa is in the attached file, ${filename}. Keep this email.`;
  const note = "To put it back: save the file, open Profile in Bulsa on Chrome, then tap Import my data. It replaces everything with what is in the file.";
  const foot = "You get this every 7 days because weekly backup is on in Bulsa. Turn it off in Profile";
  const text = [what, rows.map(([label, value]) => `- ${label}: ${value}`).join("\n"), note, `${foot}: ${SITE}/profile`].join("\n\n");
  const cell = "padding:10px 0;border-top:1px solid #e4e2df;font-size:16px;line-height:22px;color:#1c1917;";
  const body = `<p class="ink" style="margin:12px 0 20px;font-size:16px;line-height:24px;color:#1c1917;">${what}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">${rows
      .map(([label, value]) => `<tr><td class="ink line" style="${cell}">${label}</td><td class="ink line" align="right" style="${cell}font-weight:bold;">${value}</td></tr>`)
      .join("")}</table>`;
  return { subject, text, html: emailPage({ subject, body, note, foot }), attachments: [{ filename, content, contentType: "application/json" }] };
}
