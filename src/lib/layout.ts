import { Platform, useWindowDimensions } from 'react-native';

// The website gets a proper computer layout (sidebar, wide pages, grids) once
// the window is wide enough. Phones, tablets in the app, and a narrow browser
// window all keep the phone layout exactly as it is.
export const DESKTOP_MIN_WIDTH = 900;

// Pages stop growing past this, so lines of text stay readable on big screens.
export const DESKTOP_CONTENT_MAX = 1080;

// Width of the left menu on a computer.
export const SIDEBAR_WIDTH = 248;

export function useIsDesktop() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH;
}

/**
 * Side padding that centres a page in a DESKTOP_CONTENT_MAX column. Applied to
 * a navigator's scene rather than to each screen, so every screen (lists,
 * forms, details) gets it without being edited one by one.
 */
export function useDesktopGutter(available?: number) {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH;
  if (!isDesktop) return 0;
  const room = available ?? width;
  return Math.max(24, Math.floor((room - DESKTOP_CONTENT_MAX) / 2));
}
