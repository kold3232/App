import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * Makes the browser's Back button go back inside the app on the website.
 *
 * The app moves between screens without changing the page address, so Back
 * used to skip straight out to the marketing site. This keeps one spare history
 * entry in front of the app: Back uses it up, the app goes back a screen, and
 * the spare entry is put back. On the app's first screen there is nothing to go
 * back to, so Back is let through and leaves the app as normal.
 */
export function useBrowserBack(navigationRef: NavigationContainerRefWithCurrent<any>) {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const pushGuard = () => window.history.pushState({ rockservGuard: true }, '');
    pushGuard();

    const onPopState = () => {
      if (navigationRef.isReady() && navigationRef.canGoBack()) {
        navigationRef.goBack();
        pushGuard();
      }
      // Otherwise do nothing: the next Back press leaves the app.
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [navigationRef]);
}
