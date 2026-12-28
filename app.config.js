// Only the website build sets EXPO_WEB_BASE_URL (see scripts/build-site.js).
// iPhone builds and updates never do, so for them this is exactly app.json.
//
// The web settings live here on purpose. Expo works out a number for each
// iPhone build from app.json, .gitignore and the scripts in package.json, and
// phones only take updates with their own number. Changing any of those means a
// new App Store build before anybody gets another update.
module.exports = ({ config }) => {
  const baseUrl = process.env.EXPO_WEB_BASE_URL;
  if (!baseUrl) return config;
  return {
    ...config,
    web: { ...(config.web ?? {}), bundler: 'metro', output: 'single', name: 'RockServ', themeColor: '#0F1E46' },
    experiments: { ...(config.experiments ?? {}), baseUrl },
  };
};
