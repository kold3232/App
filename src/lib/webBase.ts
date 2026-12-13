import Constants from 'expo-constants';

// Where the website version of the app lives on the site, e.g. '/app' when it
// sits at rockserv.netlify.app/app. Empty for phone builds and for a site that
// serves the app at its root. Set at build time by EXPO_WEB_BASE_URL.
const raw = (Constants.expoConfig as any)?.experiments?.baseUrl ?? '';
export const WEB_BASE_PATH: string = typeof raw === 'string' ? raw.replace(/\/+$/, '') : '';
