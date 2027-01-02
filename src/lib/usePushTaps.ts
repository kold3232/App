import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import type { UserMode } from '../types';
import { confirmAction } from '../utils/alert';

// Events where the useful thing to open is the conversation itself.
const CHAT_EVENTS = new Set(['new_message', 'quote_sent']);

/**
 * Tapping a notification opens the job it is about, instead of just opening
 * the app wherever it was. Handles both a tap while the app is running and a
 * tap that launched it.
 *
 * Admin alerts also reach a phone where the admin is signed in as somebody
 * else, so those lead to the admin side rather than to that person's screens.
 */
export function usePushTaps(
  navigationRef: NavigationContainerRefWithCurrent<any>,
  mode: UserMode | null,
  ready: boolean,
  openAdmin: () => void
) {
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const openAdminRef = useRef(openAdmin);
  openAdminRef.current = openAdmin;

  useEffect(() => {
    const open = (data: Record<string, unknown> | undefined, body: string, attempt = 0) => {
      if (data?.forAdmin === true && modeRef.current !== 'admin') {
        if (!readyRef.current) {
          if (attempt < 20) setTimeout(() => open(data, body, attempt + 1), 250);
        } else if (modeRef.current === null) {
          openAdminRef.current();
        } else {
          confirmAction('Admin alert', `${body}\n\nOpening it may ask for your admin sign-in.`, 'Open admin', () => openAdminRef.current(), 'Not now');
        }
        return;
      }
      const requestId = typeof data?.requestId === 'string' ? data.requestId : undefined;
      const event = typeof data?.event === 'string' ? data.event : '';
      // News from RockServ is about no job in particular. Opening the app is enough.
      if (event === 'notice') return;
      // The right navigator may still be mounting after a cold start.
      if (!navigationRef.isReady() || !modeRef.current) {
        if (attempt < 20) setTimeout(() => open(data, body, attempt + 1), 250);
        return;
      }
      const nav = navigationRef as any;
      try {
        switch (modeRef.current) {
          case 'customer':
            if (requestId && CHAT_EVENTS.has(event)) nav.navigate('Messages', { openRequestId: requestId });
            else nav.navigate('MyRequests', requestId ? { openRequestId: requestId } : undefined);
            break;
          case 'company':
            nav.navigate('CompanyTabs', { screen: 'Dashboard', params: requestId ? { openRequestId: requestId } : undefined });
            break;
          case 'admin':
            nav.navigate(requestId ? 'Cases' : 'Queue');
            break;
          default:
            break;
        }
      } catch {
        // A screen that is not there for this account. Opening the app is enough.
      }
    };

    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) open(response.notification.request.content.data as any, response.notification.request.content.body ?? '');
    });
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      open(response.notification.request.content.data as any, response.notification.request.content.body ?? '');
    });
    return () => sub.remove();
  }, [navigationRef]);
}
