// Delivering a push through Expo, and tidying up after the tokens that die.
//
// Pulled out of send-push so the nudge job can reuse it. send-push still has
// its own copy; this is the one new code should use.
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export type PushMessage = {
  token: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

/**
 * Sends a batch and returns how many were accepted.
 *
 * Expo reports per-message failures in the response body rather than the
 * status code, so a 200 here does not mean everyone got it. A token belonging
 * to an app that has been deleted comes back as DeviceNotRegistered and will
 * never work again, so it is dropped rather than retried forever.
 */
export async function sendExpoPush(admin: any, messages: PushMessage[]): Promise<number> {
  if (messages.length === 0) return 0;

  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(
      messages.map((m) => ({ to: m.token, title: m.title, body: m.body, sound: 'default', data: m.data ?? {} }))
    ),
  });

  if (!response.ok) return 0;
  const result = await response.json();

  const dead: string[] = [];
  (result?.data ?? []).forEach((entry: any, index: number) => {
    if (entry?.status === 'error' && entry?.details?.error === 'DeviceNotRegistered') {
      dead.push(messages[index].token);
    }
  });
  await forget(admin, dead);

  return messages.length - dead.length;
}

async function forget(admin: any, dead: string[]): Promise<void> {
  if (dead.length === 0) return;
  await admin.from('push_tokens').delete().in('token', dead);
  await admin.from('admin_devices').delete().in('token', dead);
}

// The most Expo takes in one go.
const BATCH = 100;

/**
 * Sends any number of messages and says which phones Expo accepted them for.
 *
 * `unsure` is true when a batch got no answer: it may or may not have gone, so
 * the caller must not send it again. A batch Expo refused was not sent.
 */
export async function sendToMany(admin: any, messages: PushMessage[]): Promise<{ accepted: string[]; unsure: boolean }> {
  const accepted: string[] = [];
  let unsure = false;
  for (let i = 0; i < messages.length; i += BATCH) {
    const batch = messages.slice(i, i + BATCH);
    const dead: string[] = [];
    try {
      const response = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(batch.map((m) => ({ to: m.token, title: m.title, body: m.body, sound: 'default', data: m.data ?? {} }))),
      });
      if (!response.ok) {
        console.error('Expo refused a batch', response.status, await response.text());
        continue;
      }
      const result = await response.json();
      batch.forEach((m, k) => {
        const ticket = result?.data?.[k];
        if (ticket?.status === 'ok') accepted.push(m.token);
        else if (ticket?.details?.error === 'DeviceNotRegistered') dead.push(m.token);
      });
    } catch (err) {
      console.error('No answer from Expo', err);
      unsure = true;
    }
    await forget(admin, dead);
  }
  return { accepted, unsure };
}
