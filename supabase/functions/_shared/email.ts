// Email for people who get no push notifications: anyone using RockServ only
// in a browser. Sent through Resend (resend.com).
//
// Needs two secrets on the Supabase project (Edge Functions > Secrets):
//   RESEND_API_KEY  — from resend.com → API Keys
//   EMAIL_FROM      — e.g. "RockServ <hello@rockserv.app>" (domain verified in Resend)
// Optional: APP_URL (defaults to the live web app).
// Without RESEND_API_KEY this does nothing, so nothing breaks before it is set up.

export async function sendEmail(
  to: string,
  subject: string,
  text: string,
  why = 'You are getting this because you use RockServ in a browser, where app notifications are not available.'
): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('EMAIL_FROM');
  if (!key || !from || !to) return false;
  const appUrl = Deno.env.get('APP_URL') ?? 'https://rockserv.netlify.app/app/';
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text: `${text}\n\nOpen RockServ: ${appUrl}\n\n${why}`,
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
