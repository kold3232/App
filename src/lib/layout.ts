import { Platform, useWindowDimensions } from 'react-native';

// The website gets a proper computer layout (sidebar, wide pages, grids) once
// the window is wide enough. Phones, tablets in the app, and a narrow browser
// window all keep the phone layout exactly as it is.
export const DESKTOP_MIN_WIDTH = 900;

// Pages fill the window beside the menu, like a normal website. Only on very
// large screens do they stop growing, so nothing gets silly wide.
export const DESKTOP_CONTENT_MAX = 1680;

// Width of the left menu on a computer.
export const SIDEBAR_WIDTH = 248;
export const SIDEBAR_WIDTH_WIDE = 288;

// From this width a window counts as a big monitor: same pages, but the
// buttons and the menu are drawn larger so they don't look lost.
export const WIDE_MIN_WIDTH = 1680;

export function useIsWide() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= WIDE_MIN_WIDTH;
}

export function useSidebarWidth() {
  return useIsWide() ? SIDEBAR_WIDTH_WIDE : SIDEBAR_WIDTH;
}

export function useIsDesktop() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH;
}

/**
 * How many cards per row a business grid gets: one on phones, two on a
 * laptop, three on a wide monitor.
 */
export function useGridColumns() {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < DESKTOP_MIN_WIDTH) return 1;
  return width - SIDEBAR_WIDTH >= 1280 ? 3 : 2;
}

/** Width of one card in a grid row of `columns`, leaving room for the gaps. */
export function gridCardWidth(columns: number) {
  return columns === 3 ? '32.5%' : columns === 2 ? '49.4%' : undefined;
}

/**
 * Side padding that only kicks in past DESKTOP_CONTENT_MAX, so pages and
 * their header bars run the full width beside the menu. Applied to
 * a navigator's scene rather than to each screen, so every screen (lists,
 * forms, details) gets it without being edited one by one.
 */
export function useDesktopGutter(available?: number) {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH;
  if (!isDesktop) return 0;
  const room = available ?? width;
  return Math.max(0, Math.floor((room - DESKTOP_CONTENT_MAX) / 2));
}

/**
 * Settings-style pages (forms, lists of options) read badly stretched across a
 * wide monitor, so on a computer they sit in a comfortable centred column.
 * Phones: no change.
 */
export function useFormWidth() {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < DESKTOP_MIN_WIDTH) return undefined;
  return { width: '100%' as const, maxWidth: 960, alignSelf: 'center' as const };
}
