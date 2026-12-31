// The email somebody gets about a job when they have no phone to notify,
// because they only use RockServ in a browser.
//
// One email per chat until they open it, and one for every quote. The database keeps count, in
// claim_email_alert, so a busy conversation cannot fill anybody's inbox.
import { appUrl, sendEmail } from './email.ts';

// Long enough for a chat that is open on their screen to be marked as read,
// so nobody is emailed about a message they are looking at.
export const WAIT_MS = 60_000;

const WHY =
  'You are getting this because you use RockServ in a browser, where app notifications are not available. Apart from new quotes, we send one email about each chat until you open it.';

export type EmailAlert = {
  userId: string;
  requestId: string;
  /** Which side of the app the button opens. Left out for staff, who have no chat. */
  side?: 'customer' | 'business';
  title: string;
  body: string;
  /** Reading a message or a quote is what settles it. Every quote is emailed. */
  about?: 'message' | 'quote';
  /** Too important to hold back because an earlier email is unopened. */
  always?: boolean;
};

export async function emailAlert(admin: any, alert: EmailAlert, since: string): Promise<boolean> {
  const { userId, requestId, side, title, body } = alert;
  let claimed = false;
  let sent = false;
  try {
    if (!alert.always) {
      const { data: due, error } = await admin.rpc('claim_email_alert', {
        p_request_id: requestId,
        p_user_id: userId,
        p_about: alert.about ?? 'other',
        p_since: since,
      });
      if (error) throw error;
      if (due !== true) return false;
      claimed = true;
    }
    const { data: person } = await admin.auth.admin.getUserById(userId);
    const to = person?.user?.email;
    sent =
      !!to &&
      (await sendEmail(to, title, body, WHY, {
        label: side ? 'Open the chat' : 'Open RockServ',
        url: side ? `${appUrl()}?chat=${requestId}&as=${side}` : appUrl(),
      }));
  } catch (err) {
    console.error('emailAlert failed', err);
  }
  // Nothing went, so the next thing to happen on this job should try again.
  if (claimed && !sent) await admin.from('email_alerts').delete().eq('request_id', requestId).eq('user_id', userId);
  return sent;
}
