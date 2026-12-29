// Tell one person something: a push to their phone if they have the app,
// otherwise an email (for people who only use RockServ in a browser).
// Used by the server-side jobs; send-push keeps its own copy for app events.
import { adminPhones } from './adminPhones.ts';
import { sendExpoPush } from './expoPush.ts';
import { sendEmail } from './email.ts';

export async function notifyUser(
  admin: any,
  userId: string | null | undefined,
  title: string,
  body: string,
  data: Record<string, unknown> = {}
): Promise<void> {
  if (!userId) return;
  try {
    const { data: tokens } = await admin.from('push_tokens').select('token').eq('user_id', userId);
    const rows = (tokens ?? []) as { token: string }[];
    if (rows.length > 0) {
      await sendExpoPush(admin, rows.map((t) => ({ token: t.token, title, body, data })));
      return;
    }
    const { data: user } = await admin.auth.admin.getUserById(userId);
    if (user?.user?.email) await sendEmail(user.user.email, title, body);
  } catch (err) {
    // A notification is a nicety; the action it describes has already happened.
    console.error('notifyUser failed', err);
  }
}

/**
 * Tells the whole team, on every phone that gets admin alerts. `forAdmin` lets
 * the app know what was tapped, as the phone may be signed in as a customer.
 *
 * `except` leaves people out, by id. An admin with no phone is emailed, unless
 * `email` is false: for things that happen too often to email.
 */
export async function notifyAdmins(
  admin: any,
  title: string,
  body: string,
  data: Record<string, unknown> = {},
  { except = [], email = true }: { except?: (string | null | undefined)[]; email?: boolean } = {}
): Promise<number> {
  try {
    const phones = await adminPhones(admin, except);
    const tokens = [...phones.values()].flat();
    const sent = await sendExpoPush(admin, tokens.map((token) => ({ token, title, body, data: { ...data, forAdmin: true } })));
    if (email) {
      for (const [id, list] of phones) {
        if (list.length > 0) continue;
        const { data: user } = await admin.auth.admin.getUserById(id);
        if (user?.user?.email) await sendEmail(user.user.email, title, body);
      }
    }
    return sent;
  } catch (err) {
    console.error('notifyAdmins failed', err);
    return 0;
  }
}
