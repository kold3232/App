import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import type { UserMode } from '../types';
import { WEB_BASE_PATH } from './webBase';

type Link = { requestId: string; mode: 'customer' | 'company' };

function linkInAddressBar(): Link | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const requestId = params.get('chat');
  if (!requestId) return null;
  return { requestId, mode: params.get('as') === 'business' ? 'company' : 'customer' };
}

// Read once as the page loads, before anything can change the address.
const linkAtLoad = linkInAddressBar();

/**
 * Browsers get no push notifications from the app, so there is nothing to tap.
 * What people do press is the button in an alert email, /app/?chat=...&as=...,
 * and it opens the same job a tapped notification would. Somebody who has to
 * log in first is taken there once they have.
 */
export function usePushTaps(
  navigationRef: NavigationContainerRefWithCurrent<any>,
  mode: UserMode | null,
  ready: boolean,
  _openAdmin: () => void
) {
  const { setMode, customerProfile, businessAccount } = useApp();
  const link = useRef(linkAtLoad);

  useEffect(() => {
    if (!linkAtLoad) return;
    // Kept out of the address, so reloading later does not open it again.
    window.history.replaceState(window.history.state, '', `${WEB_BASE_PATH}/`);
  }, []);

  // The side they were using last may not be the side the email is about.
  useEffect(() => {
    if (ready && link.current) setMode(link.current.mode);
  }, [ready, setMode]);

  const signedIn = link.current?.mode === 'company' ? !!businessAccount : !!customerProfile;
  useEffect(() => {
    if (!ready || !link.current || mode !== link.current.mode) return;
    let timer: ReturnType<typeof setTimeout>;
    // The screens may still be appearing, or be behind the terms page.
    const open = () => {
      const target = link.current;
      if (!target) return;
      const nav = navigationRef as any;
      const names: string[] = navigationRef.isReady() ? (navigationRef.getRootState()?.routeNames ?? []) : [];
      if (!signedIn) {
        // A customer can look around without logging in, so show them where to.
        // A business is already being asked.
        if (target.mode !== 'customer') return;
        if (names.includes('Profile')) nav.navigate('Profile');
        else timer = setTimeout(open, 250);
        return;
      }
      if (target.mode === 'customer' && names.includes('Messages')) {
        nav.navigate('Messages', { openRequestId: target.requestId });
      } else if (target.mode === 'company' && names.includes('CompanyTabs')) {
        nav.navigate('CompanyTabs', { screen: 'Dashboard', params: { openRequestId: target.requestId } });
      } else {
        timer = setTimeout(open, 250);
        return;
      }
      link.current = null;
    };
    open();
    return () => clearTimeout(timer);
  }, [ready, signedIn, mode, navigationRef]);
}
