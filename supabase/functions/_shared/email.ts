// Email for people who get no push notifications: anyone using RockServ only
// in a browser. Sent through Resend (resend.com).
//
// Needs two secrets on the Supabase project (Edge Functions > Secrets):
//   RESEND_API_KEY  — from resend.com → API Keys
//   EMAIL_FROM      — e.g. "RockServ <hello@rockserv.app>" (domain verified in Resend)
// Optional: APP_URL (defaults to the live web app, and ends with a slash).
// Without RESEND_API_KEY this does nothing, so nothing breaks before it is set up.

export const appUrl = () => Deno.env.get('APP_URL') ?? 'https://rockserv.gi/app/';

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The designed version. Tables and inline styles, because that is all Outlook and Gmail reliably show. */
export function emailHtml(title: string, text: string, why: string, button: { label: string; url: string }): string {
  const font = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:#F1F5F9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F5F9;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:14px;overflow:hidden;">
<tr><td style="background:#0F1E46;padding:18px 28px;${font}font-size:20px;font-weight:700;color:#FFFFFF;">RockServ</td></tr>
<tr><td style="padding:28px 28px 8px;${font}font-size:22px;line-height:28px;font-weight:700;color:#0F172A;">${escape(title)}</td></tr>
<tr><td style="padding:0 28px 24px;${font}font-size:16px;line-height:24px;color:#334155;">${escape(text)}</td></tr>
<tr><td style="padding:0 28px 32px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#1D4ED8;border-radius:10px;"><a href="${escape(button.url)}" style="display:inline-block;padding:14px 26px;${font}font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;">${escape(button.label)}</a></td></tr></table></td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;"><tr><td style="padding:16px 28px;${font}font-size:12px;line-height:18px;color:#64748B;">${escape(why)}</td></tr></table>
</td></tr></table>
</body></html>`;
}

export async function sendEmail(
  to: string,
  subject: string,
  text: string,
  why = 'You are getting this because you use RockServ in a browser, where app notifications are not available.',
  button?: { label: string; url: string }
): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('EMAIL_FROM');
  if (!key || !from || !to) return false;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text: `${text}\n\n${button?.label ?? 'Open RockServ'}: ${button?.url ?? appUrl()}\n\n${why}`,
        ...(button ? { html: emailHtml(subject, text, why, button) } : {}),
      }),
    });
    // Resend refuses everything once the day's allowance is used up.
    if (!response.ok) console.error('Resend refused an email', response.status, await response.text());
    return response.ok;
  } catch {
    return false;
  }
}
