// Tell one person something: a push to their phone if they have the app,
// otherwise an email (for people who only use RockServ in a browser).
// Used by the server-side jobs; send-push keeps its own copy for app events.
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

export async function notifyAdmins(admin: any, title: string, body: string, data: Record<string, unknown> = {}) {
  const { data: rows } = await admin.from('admins').select('id');
  for (const a of (rows ?? []) as { id: string }[]) await notifyUser(admin, a.id, title, body, data);
}
