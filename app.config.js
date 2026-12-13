// Only the website build sets EXPO_WEB_BASE_URL (see netlify.toml). Phone
// builds and EAS updates never do, so their config is exactly app.json.
module.exports = ({ config }) => {
  const baseUrl = process.env.EXPO_WEB_BASE_URL;
  if (!baseUrl) return config;
  return { ...config, experiments: { ...(config.experiments ?? {}), baseUrl } };
};
