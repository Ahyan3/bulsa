export const SITE = "https://bulsa-six.vercel.app";
export type Email = { subject: string; text: string; html: string };

export const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The look every email from Bulsa shares. `body` is HTML; `foot` links the word Profile. */
export function emailPage({ subject, body, note, foot }: { subject: string; body: string; note: string; foot: string }): string {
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
    ${body}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td align="center" bgcolor="#0f766e" style="background-color:#0f766e;border-radius:10px;"><a href="${SITE}" style="display:block;padding:15px 20px;font-size:16px;line-height:20px;font-weight:bold;color:#ffffff;text-decoration:none;">Open Bulsa</a></td>
    </tr></table>
    <p class="soft" style="margin:20px 0 0;font-size:14px;line-height:21px;color:#6b6560;">${note}</p>
  </td></tr>
  <tr><td class="soft" style="padding:16px 4px 0;font-size:13px;line-height:19px;color:#6b6560;">${foot.replace("Profile", `<a class="link" href="${SITE}/profile" style="color:#0f766e;text-decoration:underline;">Profile</a>`)}.</td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
