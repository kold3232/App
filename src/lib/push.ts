import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// Show an alert even when the app is open, otherwise a business watching one
// screen gets no sign that a job landed on another.
// Browsers get no push notifications from the app (yet), so the web build skips this.
if (Platform.OS !== 'web') Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** This phone's push token, or null in a build that cannot have one. */
async function thisPhone(): Promise<string | null> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  return token || null;
}

/**
 * Asks permission, gets this device's Expo push token, and stores it against
 * the signed-in account.
 *
 * Returns quietly rather than throwing on every failure path — a simulator,
 * a refused prompt, Expo Go — because none of those should stop someone using
 * the app. They just will not get notifications.
 */
export async function registerForPushNotifications(
  userId: string,
  options: { ask?: boolean } = { ask: true }
): Promise<string | null> {
  // Push tokens are only issued to real hardware.
  if (Platform.OS === 'web' || !Device.isDevice) return null;

  try {
    // Android 13+ needs the channel to exist before a token is issued.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Jobs and messages',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    // Only prompt if we have never asked. Asking again after a refusal does
    // nothing on iOS anyway, and iOS only ever shows the prompt once.
    // iOS only ever shows the prompt once, so customers are asked at the
    // moment it obviously helps (after sending their first request), not the
    // second they sign in. Businesses are asked straight away: jobs are the
    // whole point for them.
    if (status !== 'granted' && existing.canAskAgain && options.ask !== false) {
      const requested = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
      status = requested.status;
    }
    if (status !== 'granted') return null;

    const token = await thisPhone();
    if (!token) return null;

    // Through an RPC rather than an upsert: a shared handset keeps the same
    // token, and claiming it back needs to see a row the select policy quite
    // rightly hides from the new account. See register_push_token in the
    // schema for why widening that policy would be worse.
    await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });

    return token;
  } catch {
    // A missing APNs key, no network, Expo Go — all end up here, and none of
    // them are worth interrupting someone over.
    return null;
  }
}

/** Called on sign-out so a shared handset stops receiving the old account's jobs. */
export async function unregisterPushToken() {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    const token = await thisPhone();
    if (token) await supabase.from('push_tokens').delete().eq('token', token);
  } catch {
    // Nothing useful to do — the next sign-in reclaims the row anyway.
  }
}

export type AdminPhone = { on: boolean; others: number };

/**
 * Whether this phone keeps getting admin alerts while signed in as somebody
 * else, or signed out. Null when it cannot get notifications at all: a
 * browser, or notifications turned off for RockServ in the phone's settings.
 */
export async function getAdminPhone(): Promise<AdminPhone | null> {
  if (Platform.OS === 'web' || !Device.isDevice) return null;
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return null;
  const token = await thisPhone();
  if (!token) return null;
  const { data, error } = await supabase.from('admin_devices').select('token, enabled');
  if (error) throw error;
  const rows = (data ?? []) as { token: string; enabled: boolean }[];
  return {
    on: rows.some((r) => r.token === token && r.enabled),
    others: rows.filter((r) => r.token !== token && r.enabled).length,
  };
}

export async function setAdminPhone(on: boolean): Promise<void> {
  const token = await thisPhone();
  if (!token) throw new Error('This phone cannot get notifications.');
  const { error } = await supabase.rpc('set_admin_device', { p_token: token, p_enabled: on });
  if (error) throw error;
}

/** For a phone that has been lost, sold or handed down. */
export async function removeOtherAdminPhones(): Promise<void> {
  const token = await thisPhone();
  if (!token) throw new Error('This phone cannot get notifications.');
  const { error } = await supabase.from('admin_devices').delete().neq('token', token);
  if (error) throw error;
}

export type PushEvent =
  | 'new_request'
  | 'new_message'
  | 'quote_sent'
  | 'quote_accepted'
  | 'request_accepted'
  | 'request_declined'
  | 'time_confirmed'
  | 'job_assigned'
  | 'job_completed'
  | 'deposit_requested'
  | 'deposit_paid'
  | 'job_paid'
  // A customer report; only admins are told.
  | 'problem_reported'
  // No job attached — these land in the admin queue and only admins hear
  // about them.
  | 'business_applied'
  | 'employee_access_requested'
  | 'category_proposed'
  | 'documents_submitted'
  | 'listing_submitted'
  | 'chat_alert';

/**
 * Asks the server to notify whoever the other party is.
 *
 * The caller never says who to notify — only which job and what happened. The
 * Edge Function works the recipient out itself, so a business cannot use this
 * to push messages at arbitrary accounts.
 *
 * Deliberately fire-and-forget: a failed notification must never fail the
 * action that triggered it.
 */
export async function sendPushForEvent(requestId: string | null, event: PushEvent) {
  try {
    await supabase.functions.invoke('send-push', { body: { requestId, event } });
  } catch {
    // Ignored on purpose — see above.
  }
}
