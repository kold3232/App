// Things somebody on the team has to deal with. Kept on the admin's To do page
// until they press Sorted, as well as sent to their phone.
import { notifyAdmins } from './notify.ts';

/** `key` names the problem, so it is only raised once however often it comes up. */
export async function raiseAlert(admin: any, key: string, title: string, body: string, requestId: string | null): Promise<void> {
  const { error } = await admin.from('admin_alerts').insert({ key, title, body, request_id: requestId });
  if (error?.code === '23505') return;
  if (error) throw error;
  await notifyAdmins(admin, title, body, { requestId, event: 'admin_alert' });
}
